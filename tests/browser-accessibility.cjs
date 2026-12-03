const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;

// Auditoría automatizada WCAG 2.0/2.1/2.2 nivel A y AA.
// Se ejecuta contra el servidor HTTP local iniciado por GitHub Actions.
const base = "http://127.0.0.1:8000";
const rutas = [
    "/",
    "/paginas/institucional.html",
    "/paginas/tecnicaturas.html",
    "/paginas/carreras/desarrollo-software.html",
    "/paginas/ingresantes.html",
    "/paginas/servicios.html",
    "/paginas/infraestructura.html",
    "/paginas/noticias.html",
    "/paginas/capacitaciones.html",
    "/paginas/buscar.html?q=tecnicatura",
    "/paginas/contacto.html"
];
const formatos = [
    { nombre: "escritorio", width: 1280, height: 800 },
    { nombre: "movil", width: 390, height: 844 }
];

const salida = process.env.QA_ACCESSIBILITY_DIR || "qa-accessibility";

async function verificar() {
    const browser = await chromium.launch({ headless: true });
    const resultados = [];
    let totalErrores = 0;
    let totalViolaciones = 0;

    try {
        for (const formato of formatos) {
            const contexto = await browser.newContext({
                viewport: { width: formato.width, height: formato.height },
                isMobile: formato.nombre === "movil",
                hasTouch: formato.nombre === "movil"
            });

            try {
                const pagina = await contexto.newPage();

                for (const ruta of rutas) {
                    const errores = [];
                    const erroresScript = error => errores.push(error.message);
                    const erroresHTTP = respuesta => {
                        if (respuesta.url().startsWith(base) && respuesta.status() >= 400) {
                            errores.push(`HTTP ${respuesta.status()}: ${respuesta.url()}`);
                        }
                    };
                    pagina.on("pageerror", erroresScript);
                    pagina.on("response", erroresHTTP);

                    try {
                        const respuesta = await pagina.goto(base + ruta, { waitUntil: "domcontentloaded" });
                        assert.equal(respuesta.status(), 200);
                        await pagina.locator("#menu-principal").waitFor({ state: "attached", timeout: 12000 });

                        // Esperar la carga inicial de módulos de contenido dinámico.
                        if (ruta.includes("noticias.html")) {
                            await pagina.locator(".noticia-tarjeta").first().waitFor();
                        }
                        if (ruta.includes("capacitaciones.html")) {
                            await pagina.locator(".tarjeta-capacitacion").first().waitFor();
                        }
                        if (ruta === "/") {
                            await pagina.locator("#noticias-destacadas .noticia-tarjeta").first().waitFor();
                        }

                        const auditoria = await new AxeBuilder({ page: pagina })
                            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
                            .analyze();

                        const hallazgos = auditoria.violations.map(violacion => ({
                            id: violacion.id,
                            impacto: violacion.impact,
                            descripcion: violacion.description,
                            ayuda: violacion.help,
                            nodos: violacion.nodes.slice(0, 12).map(nodo => ({
                                destino: nodo.target,
                                resumen: nodo.failureSummary
                            })),
                            cantidadNodos: violacion.nodes.length
                        }));
                        totalErrores += errores.length;
                        totalViolaciones += hallazgos.length;
                        const resumen = {
                            vista: formato.nombre,
                            ruta,
                            errores,
                            violaciones: hallazgos
                        };
                        resultados.push(resumen);

                        const breves = hallazgos.map(h => `${h.id}(${h.impacto}, ${h.cantidadNodos})`);
                        console.log(`AUDIT ${formato.nombre} ${ruta}: ${hallazgos.length} reglas, ${errores.length} errores; ${breves.join(", ") || "sin infracciones automatizadas"}`);
                    } catch (error) {
                        totalErrores++;
                        resultados.push({ vista: formato.nombre, ruta, error: error.message });
                        console.error(`AUDIT ERROR ${formato.nombre} ${ruta}: ${error.message}`);
                    } finally {
                        pagina.off("pageerror", erroresScript);
                        pagina.off("response", erroresHTTP);
                    }
                }
            } finally {
                await contexto.close();
            }
        }
    } finally {
        await browser.close();
        fs.mkdirSync(salida, { recursive: true });
        const informe = {
            alcance: "WCAG 2.0, 2.1 y 2.2 A/AA con axe-core, Chromium y viewport emulado",
            paginas: rutas.length,
            vistas: formatos.map(v => v.nombre),
            totalErrores,
            totalViolaciones,
            resultados
        };
        fs.writeFileSync(path.join(salida, "informe.json"), JSON.stringify(informe, null, 2));
    }

    // Además del informe, fallar el pipeline si alguna regla auditada regresa.
    if (totalErrores > 0 || totalViolaciones > 0) {
        console.error(`Auditoría fallida: ${totalErrores} errores y ${totalViolaciones} infracciones de accesibilidad.`);
        process.exitCode = 1;
    } else {
        console.log("Auditoría aprobada: 22 vistas, sin infracciones automáticas detectadas.");
    }
}

verificar().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
