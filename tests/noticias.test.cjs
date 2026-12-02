const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.resolve(__dirname, "..");
const codigo = fs.readFileSync(path.join(raiz, "js", "noticias.js"), "utf8");

function prepararNoticias() {
    const documento = {
        currentScript: { src: "https://example.org/js/noticias.js" },
        getElementById: () => null
    };

    const contexto = vm.createContext({
        document: documento,
        URL,
        Intl,
        Date,
        console
    });

    vm.runInContext(codigo, contexto, { filename: "js/noticias.js" });
    // Los filtros reales se prueban sin construir el DOM del navegador.
    vm.runInContext("renderizar = () => {};", contexto);
    return contexto;
}

const ejemplos = [
    {
        id: "uno",
        titulo: "Jornada de Innovación",
        resumen: "Presentación de proyectos",
        contenido: ["Talleres en el instituto"],
        categoria: "Institucionales",
        fecha: "2026-09-15"
    },
    {
        id: "dos",
        titulo: "Curso de programación",
        resumen: "Inscripciones abiertas",
        contenido: ["JavaScript y desarrollo web"],
        categoria: "Cursos y Servicios",
        fecha: "2025-10-20"
    },
    {
        id: "tres",
        titulo: "Innovacion y comunidad",
        resumen: "Actividades institucionales",
        contenido: ["Encuentro de estudiantes"],
        categoria: "Institucionales",
        fecha: "2026-11-01"
    }
];

function filtrar(opciones = {}) {
    const contexto = prepararNoticias();
    contexto.ejemplos = ejemplos;
    contexto.filtros = opciones;
    vm.runInContext(`
        estado.todasLasNoticias = ejemplos;
        estado.busqueda = normalizarTexto(filtros.busqueda || "");
        estado.categoria = filtros.categoria || "todas";
        estado.anio = filtros.anio || "todos";
        aplicarFiltros();
    `, contexto);

    return Array.from(vm.runInContext(
        "estado.noticiasFiltradas.map(noticia => noticia.id)",
        contexto
    ));
}

test("la búsqueda de noticias no distingue tildes ni mayúsculas", () => {
    assert.deepEqual(filtrar({ busqueda: "INNOVACIÓN" }), ["tres", "uno"]);
});

test("combina filtros de categoría, año y texto", () => {
    assert.deepEqual(
        filtrar({ busqueda: "innovacion", categoria: "Institucionales", anio: "2026" }),
        ["tres", "uno"]
    );
    assert.deepEqual(filtrar({ categoria: "Cursos y Servicios", anio: "2026" }), []);
});

test("las noticias se ordenan de la más reciente a la más antigua", () => {
    assert.deepEqual(filtrar(), ["tres", "uno", "dos"]);
});

test("el archivo de noticias tiene datos mínimos válidos e imágenes locales", () => {
    const noticias = JSON.parse(
        fs.readFileSync(path.join(raiz, "datos", "noticias.json"), "utf8")
    );
    const ids = new Set();

    assert.ok(noticias.length > 0);
    for (const noticia of noticias) {
        assert.ok(noticia.id && !ids.has(noticia.id), "Los IDs deben ser únicos");
        ids.add(noticia.id);

        for (const campo of ["titulo", "resumen", "categoria"]) {
            assert.ok(noticia[campo]?.trim(), `Falta ${campo} en ${noticia.id}`);
        }
        assert.match(noticia.fecha, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(Array.isArray(noticia.contenido), "El contenido debe ser una lista");
        if (noticia.imagen) {
            assert.ok(
                fs.existsSync(path.join(raiz, noticia.imagen)),
                `Imagen no encontrada: ${noticia.imagen}`
            );
        }
    }
});
