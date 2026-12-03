
const json = (data, status = 200) => {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
};

const hash = async value => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
};

const createToken = () => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
};

const normalizeCode = value => {
  return String(value || "").trim().toUpperCase();
};

const validText = (value, maxLength) => {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength;
};

const isAdmin = (body, env) => {
  return Boolean(
    env.ADMIN_PASSWORD &&
    typeof body.password === "string" &&
    body.password === env.ADMIN_PASSWORD
  );
};

export async function onRequest({request, env}) {
  if (request.method !== "POST") {
    return json({error: "Método no permitido."}, 405);
  }

  if (!env.DB) {
    return json({
      error: "La base D1 no está enlazada como DB."
    }, 500);
  }

  if (!env.ADMIN_PASSWORD) {
    return json({
      error: "Falta configurar ADMIN_PASSWORD en Cloudflare."
    }, 500);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({error: "El cuerpo de la solicitud no es JSON válido."}, 400);
  }

  const path = new URL(request.url).pathname
    .replace(/\/+$/, "")
    .split("/")
    .pop();

  const db = env.DB;

  try {
    /*
     * CREAR O ACTUALIZAR EVENTO
     * POST /api/event
     */
    if (path === "event") {
      if (!isAdmin(body, env)) {
        return json({error: "Contraseña del organizador incorrecta."}, 401);
      }

      if (!validText(body.name, 150)) {
        return json({
          error: "El nombre del evento es obligatorio y debe tener máximo 150 caracteres."
        }, 400);
      }

      if (!validText(body.code, 100)) {
        return json({
          error: "La clave del evento es obligatoria y debe tener máximo 100 caracteres."
        }, 400);
      }

      const budget = Number(body.budget ?? 0);

      if (!Number.isSafeInteger(budget) || budget < 0) {
        return json({
          error: "El presupuesto debe ser un número entero igual o mayor que cero."
        }, 400);
      }

      const existing = await db.prepare(
        "SELECT drawn FROM events WHERE id = 1"
      ).first();

      if (existing?.drawn) {
        return json({
          error: "El sorteo ya se realizó. No se puede modificar el evento."
        }, 409);
      }

      const codeHash = await hash(normalizeCode(body.code));

      await db.prepare(`
        INSERT INTO events (
          id,
          name,
          event_date,
          budget,
          code_hash
        )
        VALUES (1, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          event_date = excluded.event_date,
          budget = excluded.budget,
          code_hash = excluded.code_hash
      `).bind(
        body.name.trim(),
        body.date || null,
        budget,
        codeHash
      ).run();

      return json({ok: true, message: "Evento guardado correctamente."});
    }

    /*
     * REGISTRAR PARTICIPANTE
     * POST /api/participants
     */
    if (path === "participants") {
      if (!validText(body.name, 100)) {
        return json({
          error: "El nombre es obligatorio y debe tener máximo 100 caracteres."
        }, 400);
      }

      if (String(body.contact || "").length > 150) {
        return json({
          error: "El identificador no puede superar 150 caracteres."
        }, 400);
      }

      if (String(body.wish || "").length > 2000) {
        return json({
          error: "La carta no puede superar 2000 caracteres."
        }, 400);
      }

      const event = await db.prepare(
        "SELECT id, code_hash, drawn FROM events WHERE id = 1"
      ).first();

      if (!event) {
        return json({
          error: "El organizador aún no ha creado el evento."
        }, 404);
      }

      if (event.drawn) {
        return json({
          error: "El sorteo ya se realizó. No se admiten nuevos participantes."
        }, 409);
      }

      const submittedCode = await hash(normalizeCode(body.code));

      if (submittedCode !== event.code_hash) {
        return json({error: "La clave del evento es incorrecta."}, 401);
      }

      const id = crypto.randomUUID();
      const privateToken = createToken();
      const tokenHash = await hash(privateToken);

      await db.prepare(`
        INSERT INTO participants (
          id,
          event_id,
          name,
          contact,
          wish,
          token_hash
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(
        id,
        event.id,
        body.name.trim(),
        String(body.contact || "").trim(),
        String(body.wish || "").trim(),
        tokenHash
      ).run();

      return json({
        ok: true,
        id,
        token: privateToken,
        name: body.name.trim()
      });
    }

    /*
     * CONSULTAR ADMINISTRACIÓN
     * POST /api/admin
     */
    if (path === "admin") {
      if (!isAdmin(body, env)) {
        return json({
          error: "Contraseña del organizador incorrecta."
        }, 401);
      }

      const event = await db.prepare(`
        SELECT name, event_date, budget, drawn
        FROM events
        WHERE id = 1
      `).first();

      if (!event) {
        return json({
          error: "Primero debes guardar el evento."
        }, 404);
      }

      const people = await db.prepare(`
        SELECT id, name, contact, wish
        FROM participants
        WHERE event_id = 1
        ORDER BY created_at, id
      `).all();

      return json({
        event: {
          name: event.name,
          date: event.event_date,
          budget: event.budget,
          drawn: Boolean(event.drawn)
        },
        people: people.results,
        drawn: Boolean(event.drawn)
      });
    }

    /*
     * REALIZAR SORTEO
     * POST /api/draw
     */
    if (path === "draw") {
      if (!isAdmin(body, env)) {
        return json({
          error: "Contraseña del organizador incorrecta."
        }, 401);
      }

      const event = await db.prepare(
        "SELECT id, drawn FROM events WHERE id = 1"
      ).first();

      if (!event) {
        return json({
          error: "Primero debes guardar el evento."
        }, 404);
      }

      if (event.drawn) {
        return json({
          error: "El sorteo ya fue realizado."
        }, 409);
      }

      const people = (await db.prepare(`
        SELECT id
        FROM participants
        WHERE event_id = 1
        ORDER BY id
      `).all()).results;

      if (people.length < 2) {
        return json({
          error: "Se necesitan al menos 2 participantes."
        }, 400);
      }

      /*
       * Mezcla aleatoria y rechazo de asignaciones
       * en las que alguien se regale a sí mismo.
       */
      let shuffled;

      do {
        shuffled = [...people];

        for (let i = shuffled.length - 1; i > 0; i--) {
          const random = new Uint32Array(1);
          crypto.getRandomValues(random);

          const j = random[0] % (i + 1);

          [shuffled[i], shuffled[j]] = [
            shuffled[j],
            shuffled[i]
          ];
        }
      } while (
        shuffled.some((person, index) =>
          person.id === people[index].id
        )
      );

      const statements = people.map((person, index) => {
        return db.prepare(`
          UPDATE participants
          SET assigned_id = ?
          WHERE id = ?
            AND event_id = 1
        `).bind(
          shuffled[index].id,
          person.id
        );
      });

      statements.push(
        db.prepare(`
          UPDATE events
          SET drawn = 1
          WHERE id = 1
            AND drawn = 0
        `)
      );

      await db.batch(statements);

      return json({
        ok: true,
        message: "Sorteo realizado correctamente."
      });
    }

    /*
     * CONSULTAR RESULTADO PRIVADO
     * POST /api/result
     */
    if (path === "result") {
      if (!validText(body.token, 200)) {
        return json({
          error: "Falta el enlace privado."
        }, 400);
      }

      const tokenHash = await hash(body.token);

      const event = await db.prepare(`
        SELECT drawn
        FROM events
        WHERE id = 1
      `).first();

      if (!event || !event.drawn) {
        return json({
          error: "El sorteo aún no se ha realizado."
        }, 409);
      }

      const participant = await db.prepare(`
        SELECT
          assigned.name,
          assigned.wish
        FROM participants AS participant
        INNER JOIN participants AS assigned
          ON assigned.id = participant.assigned_id
        WHERE participant.token_hash = ?
          AND participant.event_id = 1
      `).bind(tokenHash).first();

      if (!participant) {
        return json({
          error: "El enlace privado es inválido."
        }, 404);
      }

      return json({
        name: participant.name,
        wish: participant.wish
      });
    }

    return json({error: "Ruta no encontrada."}, 404);

  } catch (error) {
    console.error("Error en API:", error);

    return json({
      error: "Error interno. Revisa la configuración y las tablas D1."
    }, 500);
  }
}
