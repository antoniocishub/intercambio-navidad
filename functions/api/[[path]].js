const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hash = async value => { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join(""); };
const token = () => { const bytes = new Uint8Array(32); crypto.getRandomValues(bytes); return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); };
const normalizeCode = value => String(value || "").trim().toUpperCase();
const validText = (v, max) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
const isAdmin = (body, env) => Boolean(env.ADMIN_PASSWORD && typeof body.password === "string" && body.password === env.ADMIN_PASSWORD);
const eventId = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);
  if (!env.DB) return json({ error: "La base D1 no está enlazada como DB." }, 500);
  if (!env.ADMIN_PASSWORD) return json({ error: "Falta configurar ADMIN_PASSWORD en Cloudflare." }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: "El cuerpo de la solicitud no es JSON válido." }, 400); }
  const path = new URL(request.url).pathname.replace(/\/+$/, "").split("/").pop();
  const db = env.DB;
  try {
    if (path === "event") {
      if (!isAdmin(body, env)) return json({ error: "Contraseña del organizador incorrecta." }, 401);
      if (!validText(body.name, 150) || !validText(body.code, 100)) return json({ error: "El nombre y la clave del evento son obligatorios (máximo 150 y 100 caracteres)." }, 400);
      const budget = Number(body.budget ?? 0);
      if (!Number.isSafeInteger(budget) || budget < 0) return json({ error: "El presupuesto debe ser un entero igual o mayor que cero." }, 400);
      const codeHash = await hash(normalizeCode(body.code));
      const result = await db.prepare("INSERT INTO events (name,event_date,budget,code_hash) VALUES (?,?,?,?)").bind(body.name.trim(), body.date || null, budget, codeHash).run();
      return json({ ok: true, id: result.meta.last_row_id, message: "Nuevo evento creado correctamente." });
    }
    if (path === "events") {
      const result = await db.prepare("SELECT id,name,event_date,drawn FROM events WHERE drawn=0 ORDER BY created_at DESC,id DESC").all();
      return json({ events: result.results.map(e => ({ ...e, drawn: Boolean(e.drawn) })) });
    }
    if (path === "events-admin") {
      if (!isAdmin(body, env)) return json({ error: "Contraseña del organizador incorrecta." }, 401);
      const result = await db.prepare("SELECT id,name,event_date,budget,drawn,created_at FROM events ORDER BY created_at DESC,id DESC").all();
      return json({ events: result.results.map(e => ({ ...e, drawn: Boolean(e.drawn) })) });
    }
    if (path === "participants") {
      const id = eventId(body.eventId);
      if (!id) return json({ error: "Selecciona un evento válido." }, 400);
      if (!validText(body.name, 100)) return json({ error: "El nombre es obligatorio (máximo 100 caracteres)." }, 400);
      if (String(body.contact || "").length > 150 || String(body.wish || "").length > 2000) return json({ error: "El identificador excede 150 caracteres o la carta excede 2000 caracteres." }, 400);
      const event = await db.prepare("SELECT id,code_hash,drawn FROM events WHERE id=?").bind(id).first();
      if (!event) return json({ error: "No existe ese evento." }, 404);
      if (event.drawn) return json({ error: "El sorteo ya se realizó. No se admiten nuevos participantes." }, 409);
      if (await hash(normalizeCode(body.code)) !== event.code_hash) return json({ error: "La clave del evento es incorrecta." }, 401);
      const participantId = crypto.randomUUID(), privateToken = token();
      await db.prepare("INSERT INTO participants (id,event_id,name,contact,wish,token_hash) VALUES (?,?,?,?,?,?)").bind(participantId,id,body.name.trim(),String(body.contact||"").trim(),String(body.wish||"").trim(),await hash(privateToken)).run();
      return json({ ok:true,id:participantId,token:privateToken,name:body.name.trim(),eventId:id });
    }
    if (path === "admin") {
      if (!isAdmin(body, env)) return json({ error: "Contraseña del organizador incorrecta." }, 401);
      const id = eventId(body.eventId);
      if (!id) return json({ error: "Selecciona un evento." }, 400);
      const event = await db.prepare("SELECT id,name,event_date,budget,drawn FROM events WHERE id=?").bind(id).first();
      if (!event) return json({ error: "No existe ese evento." }, 404);
      const people = await db.prepare("SELECT id,name,contact,wish FROM participants WHERE event_id=? ORDER BY created_at,id").bind(id).all();
      return json({ event:{...event,date:event.event_date,drawn:Boolean(event.drawn)},people:people.results,drawn:Boolean(event.drawn) });
    }
    if (path === "draw") {
      if (!isAdmin(body, env)) return json({ error: "Contraseña del organizador incorrecta." }, 401);
      const id = eventId(body.eventId);
      if (!id) return json({ error: "Selecciona un evento." }, 400);
      const event = await db.prepare("SELECT id,drawn FROM events WHERE id=?").bind(id).first();
      if (!event) return json({ error: "No existe ese evento." }, 404);
      if (event.drawn) return json({ error: "El sorteo ya fue realizado." }, 409);
      const people = (await db.prepare("SELECT id FROM participants WHERE event_id=? ORDER BY id").bind(id).all()).results;
      if (people.length < 2) return json({ error: "Se necesitan al menos 2 participantes." }, 400);
      let shuffled;
      do { shuffled=[...people]; for(let i=shuffled.length-1;i>0;i--){const r=new Uint32Array(1);crypto.getRandomValues(r);const j=r[0]%(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];} } while(shuffled.some((p,i)=>p.id===people[i].id));
      const statements=people.map((p,i)=>db.prepare("UPDATE participants SET assigned_id=? WHERE id=? AND event_id=?").bind(shuffled[i].id,p.id,id));
      statements.push(db.prepare("UPDATE events SET drawn=1 WHERE id=? AND drawn=0").bind(id));
      await db.batch(statements);
      return json({ok:true,message:"Sorteo realizado correctamente."});
    }
    if (path === "result") {
      if (!validText(body.token,200)) return json({error:"Falta el enlace privado."},400);
      const p=await db.prepare("SELECT assigned.name,assigned.wish,e.name AS event_name,e.event_date,e.budget FROM participants participant JOIN participants assigned ON assigned.id=participant.assigned_id AND assigned.event_id=participant.event_id JOIN events e ON e.id=participant.event_id WHERE participant.token_hash=? AND e.drawn=1").bind(await hash(body.token)).first();
      if (!p) return json({error:"El enlace privado es inválido o el sorteo aún no se ha realizado."},404);
      return json({name:p.name,wish:p.wish,eventName:p.event_name,eventDate:p.event_date,budget:p.budget});
    }
    return json({error:"Ruta no encontrada."},404);
  } catch (error) { console.error("Error en API:",error); return json({error:"Error interno de la API. Revisa la configuración de D1."},500); }
}
