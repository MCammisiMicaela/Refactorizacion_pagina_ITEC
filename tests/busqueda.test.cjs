const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.resolve(__dirname, "..");
const codigo = fs.readFileSync(path.join(raiz, "js", "busqueda.js"), "utf8");

function prepararBuscador() {
    const elementos = {
        "busqueda-resultados": { value: "" },
        "estado-busqueda": { textContent: "" },
        "resultados-busqueda": { replaceChildren() {} }
    };

    const documento = {
        currentScript: { src: "https://example.org/js/busqueda.js" },
        getElementById: id => elementos[id] || null,
        addEventListener() {}
    };

    const contexto = vm.createContext({
        document: documento,
        window: { location: { search: "" } },
        URL,
        URLSearchParams,
        console
    });

    vm.runInContext(codigo, contexto, { filename: "js/busqueda.js" });
    return contexto;
}

test("la búsqueda ignora mayúsculas, tildes y espacios externos", () => {
    const contexto = prepararBuscador();
    const resultado = vm.runInContext(
        'normalizarBusqueda("  TECNICATÚRAS ÁRBOLES  ")',
        contexto
    );
    assert.equal(resultado, "tecnicaturas arboles");
});

test("el normalizador conserva las palabras interiores de una consulta", () => {
    const contexto = prepararBuscador();
    assert.equal(
        vm.runInContext('normalizarBusqueda("  Desarrollo   de Software  ")', contexto),
        "desarrollo   de software"
    );
});

test("el índice de búsqueda contiene enlaces locales existentes", () => {
    const registros = JSON.parse(
        fs.readFileSync(path.join(raiz, "datos", "busqueda.json"), "utf8")
    );

    assert.ok(registros.length > 0);
    for (const item of registros) {
        assert.ok(item.titulo?.trim(), "Cada resultado necesita un título");
        assert.ok(item.descripcion?.trim(), "Cada resultado necesita una descripción");
        assert.ok(item.palabras?.trim(), "Cada resultado necesita palabras clave");
        assert.ok(item.url && !item.url.startsWith("/"), "Las rutas deben ser relativas");
        assert.ok(!item.url.includes(".."), "Las rutas no deben salir del proyecto");

        const ruta = item.url.split(/[?#]/)[0];
        assert.ok(
            fs.existsSync(path.join(raiz, ruta)),
            `El resultado "${item.titulo}" apunta a un archivo inexistente: ${ruta}`
        );
    }
});
