const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = "http://127.0.0.1:8000";

async function run() {
    const browser = await chromium.launch({ headless: true });

    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

        // El inicio debe cargar la navegación compartida sin errores HTTP.
        const inicio = await page.goto(base + "/", { waitUntil: "domcontentloaded" });
        assert.equal(inicio.status(), 200);
        await page.locator("#menu-principal").waitFor();
        assert.match(await page.title(), /ITEC/i);
        console.log("OK: inicio y navegación compartida");

        // El buscador debe encontrar contenidos del índice de búsqueda.
        const busqueda = await page.goto(
            base + "/paginas/buscar.html?q=tecnicatura",
            { waitUntil: "domcontentloaded" }
        );
        assert.equal(busqueda.status(), 200);
        await page.locator("#resultados-busqueda li").first().waitFor();
        assert.ok(await page.locator("#resultados-busqueda li").count() > 0);
        console.log("OK: búsqueda general con resultados");

        // Verifica renderizado de noticias, búsqueda y mensaje sin coincidencias.
        await page.goto(base + "/paginas/noticias.html", {
            waitUntil: "domcontentloaded"
        });
        await page.locator(".noticia-tarjeta").first().waitFor();
        await page.locator("#busqueda-noticias").fill("zzz-sin-resultados-itec-xyz");
        await page.waitForFunction(
            () => document.getElementById("estado-noticias")
                .textContent.includes("No se encontraron")
        );
        console.log("OK: noticias y búsqueda sin coincidencias");

        // Los campos inválidos de contacto deben mostrar mensajes accesibles.
        await page.goto(base + "/paginas/contacto.html", {
            waitUntil: "domcontentloaded"
        });
        await page.locator("#formulario-contacto button[type=submit]").click();
        assert.equal(
            await page.locator("#nombre").getAttribute("aria-invalid"),
            "true"
        );
        console.log("OK: validación de formulario de contacto");

        // Menú móvil: abre, anuncia su estado y cierra con Escape.
        const contextoMovil = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true
        });
        try {
            const movil = await contextoMovil.newPage();
            await movil.goto(base + "/", { waitUntil: "domcontentloaded" });
            const boton = movil.locator(".menu-boton");
            await boton.waitFor();
            assert.equal(await boton.getAttribute("aria-expanded"), "false");
            await boton.click();
            assert.equal(await boton.getAttribute("aria-expanded"), "true");
            await movil.keyboard.press("Escape");
            assert.equal(await boton.getAttribute("aria-expanded"), "false");
            console.log("OK: apertura y cierre accesible del menú móvil");
        } finally {
            await contextoMovil.close();
        }
    } finally {
        await browser.close();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
