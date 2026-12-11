"use strict";

// Capture the real desktop interface in a separate, disposable user profile.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const forge = path.resolve(root, "../DialogForge");
const { _electron } = require(path.join(forge, "node_modules/playwright"));
const { findMainWindowPage } = require(path.join(forge, "tests/electron/product-launch"));
const output = path.join(root, "docs/images/manual");
const helpersOnly = process.env.DIALOGR_MANUAL_HELPERS_ONLY === "1";
const outputsOnly = process.env.DIALOGR_MANUAL_OUTPUTS_ONLY === "1";
const captureIds = new Set(String(process.env.DIALOGR_MANUAL_CAPTURE_IDS || "").split(",").filter(Boolean));
const resultIds = new Set(["frequencies", "crosstable", "summaries", "onesamplettest", "independentsamplesttest", "anovahv"]);
const notesPath = path.join(root, "scripts/manual/capture-notes.json");

async function captureOutput(result, imagePath) {
    const frame = await result.evaluateHandle(node => {
        const copy = node.cloneNode(true);
        // Remove blank lines at the ends of the transcript excerpt. Keep the
        // rendered rows and their spacing inside the result, including indents.
        while (copy.firstElementChild && !copy.firstElementChild.textContent.trim()) {
            copy.firstElementChild.remove();
        }
        while (copy.lastElementChild && !copy.lastElementChild.textContent.trim()) {
            copy.lastElementChild.remove();
        }

        const frame = document.createElement("div");
        Object.assign(frame.style, {
            position: "fixed",
            inset: "0 auto auto 0",
            zIndex: "2147483647",
            width: "max-content",
            padding: "16px",
            background: "white",
            outline: "2px solid white" // Cover fractional-pixel rounding at the capture edge.
        });
        frame.append(copy);
        document.body.append(frame);
        return frame;
    });
    try {
        await frame.screenshot({ path: imagePath });
    }
    finally {
        await frame.evaluate(node => node.remove());
        await frame.dispose();
    }
}

async function run() {
    fs.mkdirSync(output, { recursive: true });
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dialogr-manual-"));
    const app = await _electron.launch({
        executablePath: require(path.join(forge, "node_modules/electron")),
        args: [path.join(root, "dist/scripts/electron-main.js"), "--product-path", root],
        cwd: root,
        env: { ...process.env, DIALOGFORGE_TEST_USER_DATA_PATH: profile }
    });

    try {
        const main = await findMainWindowPage(app);
        const mainWindow = await app.browserWindow(main);
        await mainWindow.evaluate(window => window.setSize(880, 720));
        await main.waitForFunction(() => document.body.dataset.dialogForgeReady === "1", null, { timeout: 60000 });
        await main.waitForFunction(() => document.querySelector('#consoleTerminal [data-session-phase="ready"]'), null, { timeout: 60000 });
        const source = process.env.DIALOGR_MANUAL_DATA || path.join(os.homedir(), "Downloads", "roda-ess9-v1-en.rds");
        const displaySource = process.env.DIALOGR_MANUAL_DISPLAY_DATA || path.basename(source);
        const setup = 'library(declared); ess <- readRDS(' + JSON.stringify(source) + '); stopifnot(all(vapply(ess[c("B1_polintr", "B7_trstlgl", "F2_gndr", "F3_agea", "F14_domicil", "fweight")], inherits, logical(1), "declared")))';
        await main.evaluate(async command => {
            const view = document.getElementById("visibleCommandInput").dialogForgeConsoleInputView;
            view.setText(command);
            await view.submit();
        }, setup);
        await main.waitForFunction(async () => (await window.dialogForge.refreshWorkspace()).objects.some(o => o.name === "ess"), null, { timeout: 30000 });
        await main.evaluate(() => window.dialogForge.setActiveDataset("ess"));
        console.log("ESS dataset ready with declared variables");

        if (!helpersOnly && !outputsOnly && !captureIds.size) {
        await main.evaluate(() => window.dialogForge.openDatasetEditor("ess"));
        console.log("Windows:", app.windows().map(page => page.url()));
        const editor = app.windows().find(page => /dataset.*editor/i.test(page.url()));
        if (!editor) {
            throw new Error("Dataset editor window not found");
        }
        const editorWindow = await app.browserWindow(editor);
        await editorWindow.evaluate(window => window.setSize(900, 560));
        await editor.locator("#datasetEditorTabVariables").waitFor();
        await editor.waitForTimeout(1500);
        const interestHeader = editor.locator('#datasetEditorPanelData th').filter({ hasText: 'B1_polintr' }).first();
        if (await interestHeader.count()) {
            await interestHeader.scrollIntoViewIfNeeded();
        }
        await editor.screenshot({ path: path.join(output, "data-view.png") });
        await editor.locator("#datasetEditorTabVariables").click();
        await editor.waitForTimeout(500);
        await editor.locator('[data-variable-values-editor="12"]').scrollIntoViewIfNeeded();
        await editor.screenshot({ path: path.join(output, "variable-view.png") });
        await editor.locator('[data-variable-cell="values"][data-variable-row="12"]').click();
        await editor.locator('[data-variable-values-editor="12"]').dispatchEvent("click");
        await editor.locator('#datasetValueLabelsModal').waitFor({ state: 'visible' });
        await editor.locator('#datasetValueLabelsModal .dataset-modal__dialog').screenshot({ path: path.join(output, 'declared-missing.png') });
        await editor.locator('#datasetValueLabelsCancel').click();
        }

        const selections = {
            frequencies: { c_variables: "B1_polintr" },
            crosstable: { c_rows: "B1_polintr", c_cols: "F2_gndr" },
            summaries: { c_variables: "B7_trstlgl" },
            onesamplettest: { c_variables: "F3_agea" },
            independentsamplesttest: { c_testvar: "F3_agea", c_groupvar: "F2_gndr" },
            anovahv: { c_testvar: "F3_agea", c_groupvar: "F14_domicil" },
            recode: { c_variables: "F3_agea" },
            sortby: { c_variables: "F3_agea" },
            splitby: { c_variables: "F2_gndr" },
            weightby: { c_variables: "fweight" },
            select: {},
            goto: {},
            import: {}
        };
        const manifest = [];
        for (const [id, controls] of Object.entries(selections)) {
            if (captureIds.size && !captureIds.has(id)) continue;
            if (!captureIds.size && helpersOnly && id !== "frequencies") continue;
            if (outputsOnly && !resultIds.has(id)) continue;
            const pending = app.waitForEvent("window", { timeout: 15000 });
            const opened = await main.evaluate(id => window.dialogForge.openProductDialog(id), id);
            if (opened.status !== "opened") {
                throw new Error(id + ": " + JSON.stringify(opened));
            }
            const page = await pending;
            await page.locator("#paper [data-control-name]").first().waitFor({ state: "attached" });
            const control = name => page.locator(`[data-control-name="${name}"]`).first();
            const select = async (name, value) => {
                const item = control(name).locator(`.container-item[data-value="${value}"]`).first();
                await item.waitFor({ timeout: 10000 });
                if (!await item.evaluate(node => node.classList.contains("active"))) {
                    await item.click();
                }
            };
            if (await control("c_datasets").count()) await select("c_datasets", "ess");
            for (const [name, value] of Object.entries(controls)) {
                await select(name, value);
            }
            const fill = async (name, value) => {
                const control = page.locator('[data-control-name="' + name + '"] textarea, [data-control-name="' + name + '"] input').first();
                await control.fill(value);
                await control.press("Tab");
            };
            const click = name => control(name).locator(".smart-button,.custom-checkbox,.custom-radio").first().click();
            if (["sortby", "splitby", "weightby"].includes(id)) {
                await click("addremove");
            }
            if (id === "sortby") {
                await click("cb_new");
                await fill("dsname", "ess_sorted");
            }
            if (id === "onesamplettest") {
                await fill("mu", "50");
            }
            if (id === "summaries") {
                await click("cb_summary");
            }
            if (id === "select") {
                await click("rd_new");
                await fill("expression", 'F2_gndr == "Female"');
                await fill("newname", "essf");
            }
            if (id === "recode") {
                await click("checkbox1");
                await fill("i_newvar", "agerec");
                await page.locator('[data-control-name="i_lowesto"] textarea').click();
                await fill("i_lowesto", "44");
                await fill("i_value_new", "1");
                await click("b_add");
                await page.locator('[data-control-name="i_tohighest"] textarea').click();
                await fill("i_tohighest", "45");
                await fill("i_value_new", "2");
                await click("b_add");
            }
            if (id === "import") {
                await fill("input1", source);
                await page.waitForTimeout(5000);
                await page.locator('[data-control-name="input1"] textarea, [data-control-name="input1"] input').first().evaluate((input, filename) => {
                    input.value = filename;
                }, displaySource);
                await fill("input2", "ess");
            }
            if (id === "frequencies") await click("cb_vlabel");
            if (id === "frequencies" && !outputsOnly) {
                const variables = page.locator('[data-control-name="c_variables"]');
                await variables.hover();
                await page.keyboard.press(process.platform === "darwin" ? "Meta+f" : "Control+f");
                await page.locator('.preview-container-search-input').fill("trstlgl");
                await page.locator("#paper").screenshot({ path: path.join(output, "variable-search.png") });
                await page.keyboard.press("Escape");
                await page.mouse.move(5, 5);
                await page.locator("#paper").screenshot({ path: path.join(output, "selected-variables.png") });
                await page.locator("#dialogQuickActionsHotspot").hover();
                await page.locator("#dialogSendToScriptEditor").hover();
                await page.waitForTimeout(400);
                await page.screenshot({ path: path.join(output, "send-to-syntax.png") });
                if (helpersOnly) {
                    console.log("Captured variable pinning, search, and Send to Script Editor controls");
                    await page.close();
                    continue;
                }
                await page.mouse.move(5, 5);
            }
            await page.waitForTimeout(350);
            await page.locator("#paper").evaluate(element => {
                element.scrollTop = 0;
                element.scrollLeft = 0;
            });
            if (!outputsOnly) {
                await page.locator("#paper").screenshot({ path: path.join(output, id + ".png") });
            }
            manifest.push({ id, text: await page.locator("#paper").innerText() });
            if (resultIds.has(id)) {
                const previousId = await main.locator('[data-execution-id]').evaluateAll(rows => rows.at(-1)?.dataset.executionId ?? null);
                await click("b_run");
                await main.waitForFunction(previousId => {
                    const row = Array.from(document.querySelectorAll('[data-execution-id]')).at(-1);
                    const prompt = document.querySelector('#consoleTerminal [data-session-phase="ready"]');
                    return prompt?.dataset.runtimeBusy === "false"
                        && row && row.dataset.executionId !== previousId && row.children.length > 1;
                }, previousId, { timeout: 30000 });
                const result = main.locator('[data-execution-id]').last().locator(':scope > div').last();
                const resultText = await result.innerText();
                if (/Error|could not find function/.test(resultText)) {
                    throw new Error(id + " failed: " + resultText);
                }
                await captureOutput(result, path.join(output, id + "-output.png"));
                manifest[manifest.length - 1].result = resultText;
                console.log("Captured " + id + " output");
            }
            if (["splitby", "weightby"].includes(id)) {
                await click("b_reset");
            }
            if (!page.isClosed()) await page.close();
        }
        if (!helpersOnly) {
            const notes = outputsOnly || captureIds.size ? require(notesPath) : [];
            for (const entry of manifest) {
                const previous = notes.find(note => note.id === entry.id);
                if (outputsOnly && previous) previous.result = entry.result;
                else if (previous) Object.assign(previous, entry);
                else notes.push(entry);
            }
            fs.writeFileSync(notesPath, JSON.stringify(notes, null, 2) + "\n");
        }
    }
    finally {
        await app.close();
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
