
export async function onRequestPost({ request, env }) {
    try {
        const datos = await request.json();

        const { nombre, fecha, presupuesto, codigo } = datos;

        if (!nombre || !codigo) {
            return Response.json(
                { error: "El nombre y la clave son obligatorios." },
                { status: 400 }
            );
        }

        const resultado = await env.DB.prepare(`
            INSERT INTO intercambios
                (nombre, fecha_intercambio, presupuesto, codigo)
            VALUES (?, ?, ?, ?)
        `)
        .bind(
            nombre,
            fecha || null,
            presupuesto || null,
            codigo
        )
        .run();

        return Response.json({
            mensaje: "Intercambio guardado correctamente.",
            id: resultado.meta.last_row_id
        });

    } catch (error) {
        return Response.json(
            { error: "No se pudo guardar el intercambio." },
            { status: 500 }
        );
    }
}
