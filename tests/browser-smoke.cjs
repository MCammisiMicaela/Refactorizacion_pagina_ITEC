const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const fs = require("node:fs");
const path = require("node:path");

const base = "http://127.0.0.1:8000";
const capturasDir = process.env.QA_SCREENSHOTS_DIR;

async function cargarYComprobarImagenes(pagina, seccion) {
    const fallas = await pagina.evaluate(async () => {
        const imagenes = [...document.querySelectorAll("img[src]")]
            .filter(imagen => imagen.id !== "visor-foto");
        imagenes.forEach(imagen => {
            if (imagen.loading === "lazy") imagen.loading = "eager";
        });
        await Promise.all(imagenes.map(imagen => imagen.decode().catch(() => null)));
        return imagenes
            .filter(imagen => imagen.naturalWidth === 0)
            .map(imagen => imagen.getAttribute("src"));
    });
    assert.deepEqual(fallas, [], "Imágenes sin cargar en " + seccion + ": " + fallas.join(", "));
}


async function guardarCaptura(pagina, nombre) {
    if (!capturasDir) return;
    fs.mkdirSync(capturasDir, { recursive: true });
    await pagina.screenshot({ path: path.join(capturasDir, nombre), fullPage: true });
}

async function run() {
    const browser = await chromium.launch({ headless: true });

    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

        // El inicio debe cargar la navegación compartida sin errores HTTP.
        const inicio = await page.goto(base + "/", { waitUntil: "domcontentloaded" });
        assert.equal(inicio.status(), 200);
        await page.locator("#menu-principal").waitFor();
        assert.match(await page.title(), /ITEC/i);
        await page.locator(".pie-aclaracion").waitFor();
        assert.equal(
            await page.locator(".whatsapp-flotante").evaluate(enlace =>
                getComputedStyle(enlace).position
            ),
            "fixed",
            "En escritorio, WhatsApp debe mantener su posición flotante"
        );
        const textoPie = await page.locator("footer.pie").innerText();
        assert.doesNotMatch(textoPie, /@media\s*\(/i);
        assert.match(textoPie, /Instituto Tecnológico El Molino/);
        await page.locator("#noticias-destacadas .noticia-tarjeta").first().waitFor();
        await cargarYComprobarImagenes(page, "Inicio escritorio");
        await guardarCaptura(page, "01-inicio-escritorio.png");
        console.log("OK: pie sin CSS visible");
        console.log("OK: inicio y navegación compartida");

        // Las personas que navegan con teclado pueden abrir y cerrar submenús.
        const resumenInstitucional = page.locator(".menu-grupo summary").first();
        await resumenInstitucional.focus();
        await page.keyboard.press("Enter");
        assert.equal(
            await page.locator(".menu-grupo").first().evaluate(grupo => grupo.open),
            true,
            "Enter debe abrir un submenú"
        );
        await page.keyboard.press("Escape");
        assert.equal(
            await page.locator(".menu-grupo").first().evaluate(grupo => grupo.open),
            false,
            "Escape debe cerrar el submenú"
        );
        assert.equal(
            await resumenInstitucional.evaluate(elemento => elemento === document.activeElement),
            true,
            "Escape debe restituir el foco al encabezado del submenú"
        );
        console.log("OK: navegación de submenús con teclado");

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

        // Los filtros de capacitaciones deben permitir recuperar todos los resultados.
        const paginaCapacitaciones = await page.goto(base + "/paginas/capacitaciones.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(paginaCapacitaciones.status(), 200);
        await page.locator("#grid-capacitaciones .tarjeta-capacitacion").first().waitFor();
        const ofertasIniciales = await page.locator("#grid-capacitaciones .tarjeta-capacitacion").count();
        assert.ok(ofertasIniciales > 0);
        await page.locator("#busqueda-texto").fill("zzz-sin-coincidencias-itec-xyz");
        await page.locator("#grid-capacitaciones .sin-resultados").waitFor();
        assert.match(await page.locator("#estado-capacitaciones").innerText(), /No se encontraron/);
        await page.locator("#grid-capacitaciones .sin-resultados button").click();
        assert.equal(await page.locator("#busqueda-texto").inputValue(), "");
        assert.equal(await page.locator("#grid-capacitaciones .tarjeta-capacitacion").count(), ofertasIniciales);

        // El modal de una propuesta debe abrirse, tener contenido y cerrar con Escape.
        await page.locator("#grid-capacitaciones .boton-detalle").first().click();
        assert.equal(await page.locator("#modal-detalle").evaluate(dialogo => dialogo.open), true);
        assert.ok((await page.locator("#modal-detalle-titulo").innerText()).trim().length > 0);
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.getElementById("modal-detalle").open);
        await guardarCaptura(page, "09-capacitaciones-escritorio.png");
        console.log("OK: filtros, restablecimiento y modal de capacitaciones");

        // La preinscripción es una simulación: valida, pero no guarda ni envía información.
        const ingreso = await page.goto(base + "/paginas/ingresantes.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(ingreso.status(), 200);
        await page.locator("#simular-preinscripcion").click();
        assert.match(
            await page.locator("#estado-preinscripcion").innerText(),
            /Revisá los campos obligatorios/
        );
        await page.locator("#carrera-preinscripcion").selectOption("desarrollo-software");
        await page.locator("#nombre-preinscripcion").fill("Persona de prueba");
        await page.locator("#correo-preinscripcion").fill("prueba@example.com");
        await page.locator("#confirmacion-demo").check();
        await page.locator("#simular-preinscripcion").click();
        assert.match(
            await page.locator("#estado-preinscripcion").innerText(),
            /Simulación completada para Desarrollo de Software/
        );
        assert.match(
            await page.locator("#estado-preinscripcion").innerText(),
            /no se enviaron ni se guardaron/i
        );
        await guardarCaptura(page, "10-ingresantes-simulacion.png");
        console.log("OK: validación y simulación de preinscripción");

        // El boletín es una demostración, sin registro real de suscriptores.
        await page.goto(base + "/", { waitUntil: "domcontentloaded" });
        await page.locator("#formulario-boletin button[type=submit]").click();
        assert.equal(await page.locator("#boletin-nombre").getAttribute("aria-invalid"), "true");
        assert.match(await page.locator("#resultado-boletin").innerText(), /Revisá los campos/);
        await page.locator("#boletin-nombre").fill("Persona de prueba");
        await page.locator("#boletin-correo").fill("prueba@example.com");
        await page.locator("#formulario-boletin button[type=submit]").click();
        assert.match(await page.locator("#resultado-boletin").innerText(), /Demostración completada/);
        assert.equal(await page.locator("#boletin-correo").inputValue(), "");
        console.log("OK: formulario de novedades sin almacenamiento");

        // Los campos inválidos de contacto deben mostrar mensajes accesibles.
        await page.goto(base + "/paginas/contacto.html", {
            waitUntil: "domcontentloaded"
        });
        await page.locator("#formulario-contacto button[type=submit]").click();
        assert.equal(
            await page.locator("#nombre").getAttribute("aria-invalid"),
            "true"
        );
        assert.match(
            await page.locator("#nombre").getAttribute("aria-describedby") || "",
            /\berror-nombre\b/,
            "El campo inválido debe estar asociado con su mensaje de error"
        );
        assert.match(await page.locator("#error-nombre").innerText(), /Ingresá tu nombre/);
        assert.equal(await page.locator("#resultado-formulario").getAttribute("data-estado"), "error");
        assert.equal(await page.evaluate(() =>
            getComputedStyle(document.getElementById("resultado-formulario")).color ===
            getComputedStyle(document.getElementById("error-nombre")).color
        ), true, "El aviso de error debe usar el mismo color que los errores de campo");
        await page.locator(".pie-aclaracion").waitFor();
        assert.doesNotMatch(await page.locator("footer.pie").innerText(), /@media\s*\(/i);
        await cargarYComprobarImagenes(page, "Contacto");
        await guardarCaptura(page, "02-contacto-validacion.png");

        // Tras completar los campos, la consulta debe prepararse sin errores.
        await page.locator("#nombre").fill("Persona de prueba");
        await page.locator("#correo").fill("prueba@example.com");
        await page.locator("#motivo").selectOption("Inscripciones");
        await page.locator("#mensaje").fill("Necesito información sobre la inscripción.");
        await page.locator("#aceptacion").check();
        assert.equal(await page.locator("#resultado-formulario").getAttribute("data-estado"), null);
        await page.locator("#formulario-contacto button[type=submit]").click();
        assert.equal(await page.locator("#resultado-formulario").getAttribute("data-estado"), "listo");
        assert.match(
            await page.locator("#resultado-formulario").innerText(),
            /La consulta está preparada/
        );
        assert.equal(await page.locator("#nombre").getAttribute("aria-invalid"), "false");
        console.log("OK: mensajes accesibles de error y preparación de consulta");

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
            assert.equal(
                await boton.evaluate(elemento => elemento === document.activeElement),
                true,
                "Al pulsar Escape, el foco debe volver al botón del menú"
            );
            assert.equal(
                await movil.locator(".whatsapp-flotante").evaluate(enlace =>
                    getComputedStyle(enlace).position
                ),
                "static",
                "WhatsApp no debe cubrir contenido en el viewport móvil"
            );
            const ancho = await movil.evaluate(() => ({
                documento: document.documentElement.scrollWidth,
                ventana: window.innerWidth
            }));
            assert.ok(ancho.documento <= ancho.ventana + 2,
                `Desbordamiento horizontal móvil: ${ancho.documento} > ${ancho.ventana}`);
            await movil.locator("#noticias-destacadas .noticia-tarjeta").first().waitFor();
            await cargarYComprobarImagenes(movil, "Inicio móvil");
            await guardarCaptura(movil, "03-inicio-movil.png");
            console.log("OK: apertura y cierre accesible del menú móvil");
        } finally {
            await contextoMovil.close();
        }

        // Inspección de páginas vinculadas a los aportes de este proyecto.
        const infraestructura = await page.goto(base + "/paginas/infraestructura.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(infraestructura.status(), 200);
        await page.locator("main h1").waitFor();
        const abrirVisor = page.locator(".espacio-imagen-boton").first();
        await abrirVisor.waitFor();
        await abrirVisor.click();
        assert.equal(await page.locator("#visor-imagen").evaluate(dialogo => dialogo.open), true);
        assert.equal(
            await page.locator("#visor-foto").evaluate(async imagen => {
                try {
                    await imagen.decode();
                    return imagen.naturalWidth > 0;
                } catch {
                    return false;
                }
            }),
            true,
            "La imagen ampliada de Infraestructura debe cargar correctamente"
        );
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.getElementById("visor-imagen").open);
        await page.waitForFunction(() => !document.getElementById("visor-foto").hasAttribute("src"));
        assert.equal(await abrirVisor.evaluate(elemento => elemento === document.activeElement), true);
        await cargarYComprobarImagenes(page, "Infraestructura");
        await guardarCaptura(page, "04-infraestructura-escritorio.png");
        console.log("OK: Infraestructura y visor accesible");

        const tecnicaturas = await page.goto(base + "/paginas/tecnicaturas.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(tecnicaturas.status(), 200);
        await page.locator("main h1").waitFor();
        assert.ok(await page.locator('a[href*="carreras/"]').count() >= 6);
        await cargarYComprobarImagenes(page, "Tecnicaturas");
        await guardarCaptura(page, "05-tecnicaturas-escritorio.png");
        console.log("OK: seis enlaces de tecnicaturas");

        const servicios = await page.goto(base + "/paginas/servicios.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(servicios.status(), 200);
        await page.locator("#servicios-tecnologicos").waitFor();
        await cargarYComprobarImagenes(page, "Servicios para empresas");
        await guardarCaptura(page, "06-servicios-escritorio.png");
        console.log("OK: Servicios para empresas");

        const carrera = await page.goto(base + "/paginas/carreras/desarrollo-software.html", {
            waitUntil: "domcontentloaded"
        });
        assert.equal(carrera.status(), 200);
        await page.locator("main h1").waitFor();
        await cargarYComprobarImagenes(page, "Detalle Desarrollo de Software");
        await guardarCaptura(page, "07-desarrollo-software.png");
        console.log("OK: página de Desarrollo de Software");

        const contextoAngosto = await browser.newContext({
            viewport: { width: 320, height: 720 },
            isMobile: true,
            hasTouch: true
        });
        try {
            const angosto = await contextoAngosto.newPage();
            await angosto.goto(base + "/", { waitUntil: "domcontentloaded" });
            await angosto.locator("#menu-principal").waitFor({ state: "attached" });
            await angosto.locator("#noticias-destacadas .noticia-tarjeta").first().waitFor();
            const medidas = await angosto.evaluate(() => ({
                contenido: document.documentElement.scrollWidth,
                pantalla: window.innerWidth
            }));
            assert.ok(medidas.contenido <= medidas.pantalla + 2,
                "Desbordamiento a 320px: " + medidas.contenido + " > " + medidas.pantalla);
            const contactoMovil = angosto.locator(".whatsapp-flotante");
            assert.equal(await contactoMovil.evaluate(enlace =>
                getComputedStyle(enlace).position
            ), "static", "WhatsApp debe integrarse al pie a 320px");
            assert.equal(await contactoMovil.evaluate(enlace =>
                Boolean(enlace.closest("footer.pie"))
            ), true, "WhatsApp debe permanecer en el pie de página");
            assert.match(await contactoMovil.getAttribute("href"), /^https:\/\/wa\.me\//);
            await contactoMovil.scrollIntoViewIfNeeded();
            assert.ok(await contactoMovil.isVisible(), "WhatsApp debe ser visible en el pie");
            await angosto.evaluate(() => window.scrollTo(0, 0));
            await cargarYComprobarImagenes(angosto, "Inicio a 320px");
            await guardarCaptura(angosto, "08-inicio-movil-320.png");
            console.log("OK: sin desbordamiento horizontal a 320px");
        } finally {
            await contextoAngosto.close();
        }
    } finally {
        await browser.close();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
