const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.resolve(__dirname, "..");

function listarPaginas(directorio) {
    return fs.readdirSync(directorio, { withFileTypes: true }).flatMap(entrada => {
        const ruta = path.join(directorio, entrada.name);
        if (entrada.isDirectory()) return listarPaginas(ruta);
        return entrada.isFile() && entrada.name.endsWith(".html") ? [ruta] : [];
    });
}

const paginas = [
    path.join(raiz, "index.html"),
    path.join(raiz, "componentes", "estructura.html"),
    ...listarPaginas(path.join(raiz, "paginas"))
];

function leerIds(archivo) {
    const html = fs.readFileSync(archivo, "utf8");
    return new Set([...html.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)].map(item => item[2]));
}

test("los enlaces y recursos locales de todas las páginas existen y sus anclas son válidas", () => {
    let referenciasComprobadas = 0;
    const errores = [];

    for (const archivo of paginas) {
        const html = fs.readFileSync(archivo, "utf8");
        const relativo = path.relative(raiz, archivo).split(path.sep).join("/");

        // La plantilla compartida se inserta desde la raíz del proyecto.
        const base = relativo === "componentes/estructura.html"
            ? "https://itec.test/index.html"
            : "https://itec.test/" + relativo;

        const atributos = html.matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/gi);
        for (const coincidencia of atributos) {
            const valor = coincidencia[2].replace(/&amp;/g, "&");
            if (!valor || valEsExterno(valor)) continue;

            let destino;
            try {
                destino = new URL(valor, base);
            } catch {
                errores.push(relativo + ": URL inválida: " + valor);
                continue;
            }

            const ruta = path.resolve(raiz, decodeURIComponent(destino.pathname.slice(1)));
            const dentro = ruta === raiz || ruta.startsWith(raiz + path.sep);
            if (!dentro || !fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) {
                errores.push(relativo + ": archivo no encontrado: " + valor);
                continue;
            }

            referenciasComprobadas++;
            if (destino.hash && ruta.endsWith(".html")) {
                const id = decodeURIComponent(destino.hash.slice(1));
                if (id && !leerIds(ruta).has(id)) {
                    errores.push(relativo + ": ancla inexistente: " + valor);
                }
            }
        }
    }

    assert.ok(referenciasComprobadas > 0, "Se esperaba revisar recursos locales");
    assert.deepEqual(errores, [], errores.join("\n"));
});

function valEsExterno(valor) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(valor);
}
