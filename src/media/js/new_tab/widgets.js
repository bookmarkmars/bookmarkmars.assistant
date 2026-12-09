($ => {
    "use strict";

    /**
     * Phase B strip: Calendar, Memo, file conversion, and tool links.
     */
    $.WidgetsHelper = function (n) {

        const MEMO_KEY = "nt_memos";
        const VIS_KEY = "n/widgetsVisible";

        /**
         * @returns {Promise}
         */
        this.init = async () => {
            if (!n.elm.widgets || !n.elm.widgets.wrapper) {
                return;
            }

            const visible = n.helper.dao.getData(VIS_KEY);
            if (visible === false || visible === "hide") {
                n.elm.widgets.wrapper.addClass($.cl.hidden);
                return;
            }

            renderCalendar();
            await renderMemo();
            renderConvert();
            await renderTools();
            initEvents();
        };

        const renderCalendar = () => {
            const box = n.elm.widgets.calendar;
            if (!box || (typeof box.length === "function" ? box.length() < 1 : !box[0])) {
                return;
            }
            box.html("");

            const now = new Date();
            const pageLang = n.helper.i18n.getLanguage() || "en";
            const locale = calendarLocale(pageLang);
            const week = weekInfo(locale);
            const monthLabel = formatDate(locale, civil({ month: "short", year: "numeric" }), now);
            const fullLabel = formatDate(locale, civil({ weekday: "long", year: "numeric", month: "long", day: "numeric" }), now);

            if (fullLabel) {
                box.attr("aria-label", fullLabel);
            }
            $("<div></div>").addClass("nt-cal-month").text(monthLabel || now.toDateString()).appendTo(box);

            const extra = extraCalendarLine(pageLang, now);
            if (extra) {
                $("<div></div>").addClass("nt-cal-sub").text(extra).appendTo(box);
            }

            const grid = $("<div></div>").addClass("nt-cal-grid").appendTo(box);
            weekdayLabels(locale, week.firstDay).forEach((label, i) => {
                const intlDay = ((week.firstDay - 1 + i) % 7) + 1;
                const cell = $("<span></span>").addClass("nt-cal-wd").text(label);
                if (week.weekend.indexOf(intlDay) !== -1) {
                    cell.addClass("nt-cal-weekend");
                }
                cell.appendTo(grid);
            });

            const year = now.getFullYear();
            const month = now.getMonth();
            const first = new Date(year, month, 1);
            const intlFirst = first.getDay() === 0 ? 7 : first.getDay();
            const offset = (intlFirst - week.firstDay + 7) % 7;
            const days = new Date(year, month + 1, 0).getDate();

            for (let i = 0; i < offset; i++) {
                $("<span></span>").addClass("nt-cal-empty").attr("aria-hidden", "true").appendTo(grid);
            }
            for (let day = 1; day <= days; day++) {
                const date = new Date(year, month, day);
                const intlDay = date.getDay() === 0 ? 7 : date.getDay();
                const cell = $("<span></span>").text(formatNumber(locale, day));
                if (week.weekend.indexOf(intlDay) !== -1) {
                    cell.addClass("nt-cal-weekend");
                }
                if (day === now.getDate()) {
                    cell.addClass("nt-cal-today").attr("aria-current", "date");
                }
                cell.appendTo(grid);
            }
        };

        /**
         * Extension codes mx/cl are not Intl locales. Keep the browser region
         * when it is the same language, so en follows en-US or en-GB week rules.
         */
        const calendarLocale = (pageLang) => {
            const alias = { mx: "es-MX", cl: "es-CL" };
            let locale = alias[pageLang] || String(pageLang).replace(/_/g, "-");
            try {
                const ui = $.api.i18n.getUILanguage();
                if (ui) {
                    const uiTag = String(ui).replace(/_/g, "-");
                    const pageBase = locale.split("-")[0].toLowerCase();
                    const uiBase = uiTag.split("-")[0].toLowerCase();
                    if (pageBase === uiBase && uiTag.length > locale.length) {
                        locale = uiTag;
                    }
                }
            } catch (e) {
                // keep the page language
            }
            try {
                if (Intl.DateTimeFormat.supportedLocalesOf(locale).length) {
                    return locale;
                }
            } catch (e) {
                // invalid tag
            }
            return "en";
        };

        /**
         * Intl weekInfo: 1 = Monday … 7 = Sunday. Older Chrome gets a regional fallback.
         */
        const weekInfo = (locale) => {
            try {
                const loc = new Intl.Locale(locale);
                const info = typeof loc.getWeekInfo === "function" ? loc.getWeekInfo() : loc.weekInfo;
                if (info && info.firstDay >= 1 && info.firstDay <= 7) {
                    const weekend = Array.isArray(info.weekend) && info.weekend.length ? info.weekend : [6, 7];
                    return { firstDay: info.firstDay, weekend: weekend };
                }
            } catch (e) {
                // weekInfo missing
            }
            const tag = String(locale || "").toLowerCase();
            const base = tag.split("-")[0];
            if (base === "ar" || base === "fa") {
                return { firstDay: 6, weekend: [5, 6] };
            }
            const sundayFirst = base === "ja" || base === "ko" || base === "he" || base === "th"
                || tag === "en" || tag.indexOf("en-us") === 0 || tag.indexOf("en-ca") === 0 || tag.indexOf("en-ph") === 0
                || tag.indexOf("zh-tw") === 0 || tag.indexOf("zh-hk") === 0 || tag.indexOf("pt-br") === 0;
            return { firstDay: sundayFirst ? 7 : 1, weekend: [6, 7] };
        };

        const weekdayLabels = (locale, firstDay) => {
            const labels = [];
            const monday = new Date(2024, 0, 1);
            for (let i = 0; i < 7; i++) {
                const intlDay = ((firstDay - 1 + i) % 7) + 1;
                const date = new Date(monday);
                date.setDate(monday.getDate() + (intlDay - 1));
                labels.push(formatDate(locale, civil({ weekday: "narrow" }), date));
            }
            return labels;
        };

        /**
         * One local-calendar line beside the Gregorian month.
         * Lunar for Chinese, Hijri for Arabic, Buddhist year for Thai,
         * Persian, Hebrew, and the Japanese era.
         */
        const extraCalendarLine = (pageLang, now) => {
            const tag = String(pageLang || "").replace(/_/g, "-").toLowerCase();
            const base = tag.split("-")[0];
            let spec = null;
            if (base === "zh") {
                const trad = tag.indexOf("tw") !== -1 || tag.indexOf("hk") !== -1 || tag.indexOf("mo") !== -1 || tag.indexOf("hant") !== -1;
                spec = {
                    locale: trad ? "zh-TW-u-ca-chinese" : "zh-CN-u-ca-chinese",
                    opt: { month: "long", day: "numeric" }
                };
            } else if (base === "ar") {
                spec = { locale: "ar-SA-u-ca-islamic-umalqura", opt: { day: "numeric", month: "long", year: "numeric" } };
            } else if (base === "th") {
                spec = { locale: "th-TH-u-ca-buddhist", opt: { year: "numeric" } };
            } else if (base === "fa") {
                spec = { locale: "fa-IR-u-ca-persian", opt: { day: "numeric", month: "long", year: "numeric" } };
            } else if (base === "he") {
                spec = { locale: "he-IL-u-ca-hebrew", opt: { day: "numeric", month: "long", year: "numeric" } };
            } else if (base === "ja") {
                spec = { locale: "ja-JP-u-ca-japanese", opt: { era: "long", year: "numeric" } };
            }
            if (!spec) {
                return "";
            }
            return formatDate(spec.locale, spec.opt, now);
        };

        const civil = (options) => {
            options.calendar = "gregory";
            return options;
        };

        const formatDate = (locale, options, date) => {
            try {
                return new Intl.DateTimeFormat(locale, options).format(date);
            } catch (e) {
                return "";
            }
        };

        const formatNumber = (locale, value) => {
            try {
                return new Intl.NumberFormat(locale).format(value);
            } catch (e) {
                return String(value);
            }
        };

        const isBlankMemo = (val) => {
            const t = (val || "").trim();
            return !t || /^untitled$/i.test(t);
        };

        const loadMemos = () => {
            return new Promise((resolve) => {
                $.api.storage.local.get([MEMO_KEY], (obj) => {
                    const list = obj[MEMO_KEY];
                    if (!Array.isArray(list)) {
                        resolve(["", "", ""]);
                        return;
                    }
                    // Drop legacy "Untitled" defaults so friendly placeholders can show
                    const cleaned = list.map((v) => (isBlankMemo(v) ? "" : v));
                    const changed = cleaned.some((v, i) => v !== (list[i] || ""));
                    if (changed) {
                        saveMemos([cleaned[0] || "", cleaned[1] || "", cleaned[2] || ""]);
                    }
                    resolve(cleaned);
                });
            });
        };

        const saveMemos = (list) => {
            return new Promise((resolve) => {
                $.api.storage.local.set({ [MEMO_KEY]: list }, () => resolve());
            });
        };

        const renderMemo = async () => {
            const box = n.elm.widgets.memo;
            if (!box || (typeof box.length === "function" ? box.length() < 1 : !box[0])) {
                return;
            }
            box.html("");

            const title = n.helper.i18n.get("new_tab_memo_title") || "Memos";
            const hint = n.helper.i18n.get("new_tab_memo_hint") || "Click a line to edit · saved automatically";
            $("<div></div>").addClass("nt-memo-head").text(title).appendTo(box);
            $("<div></div>").addClass("nt-memo-hint").text(hint).appendTo(box);

            const list = await loadMemos();
            const wrap = $("<div></div>").addClass("nt-memo-list").appendTo(box);
            const placeholders = [
                n.helper.i18n.get("new_tab_memo_placeholder_1") || "A thought…",
                n.helper.i18n.get("new_tab_memo_placeholder_2") || "Save for later…",
                n.helper.i18n.get("new_tab_memo_placeholder_3") || "Remember…"
            ];

            for (let i = 0; i < 3; i++) {
                const val = isBlankMemo(list[i]) ? "" : (list[i] || "");
                const input = $("<input />")
                    .attr({
                        type: "text",
                        maxlength: "80",
                        placeholder: placeholders[i],
                        "data-memo-idx": String(i),
                        autocomplete: "off",
                        spellcheck: "false"
                    })
                    .appendTo(wrap);
                // jsu has no .val() — set native value
                if (input[0]) {
                    input[0].value = val;
                }
            }

        };

        const renderConvert = () => {
            const box = n.elm.widgets.convert;
            if (!box || (typeof box.length === "function" ? box.length() < 1 : !box[0])) {
                return;
            }
            box.html("");
            const convertTitle = n.helper.i18n.get("new_tab_convert_title") || "Convert files";
            const convert = $("<button></button>")
                .attr({
                    type: "button",
                    title: convertTitle
                })
                .addClass("nt-convert-btn")
                .appendTo(box);
            $("<span></span>").addClass("nt-convert-title").text(convertTitle).appendTo(convert);
            $("<span></span>").addClass("nt-convert-mark").html(
                "<span class=\"doc\">" +
                    "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\">" +
                        "<path d=\"M7 3.5h6.8L18.5 8v12.2A1.3 1.3 0 0 1 17.2 21.5H7A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5z\"/>" +
                        "<path d=\"M13.5 3.8V8.2H18\"/>" +
                        "<path d=\"M8.5 12.2h7M8.5 15.6h7\"/>" +
                    "</svg>" +
                "</span>" +
                "<span class=\"arrow\">" +
                    "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\">" +
                        "<path d=\"M4.5 12h13\"/>" +
                        "<path d=\"M13 7.2 18.8 12 13 16.8\"/>" +
                    "</svg>" +
                "</span>" +
                "<span class=\"pic\">" +
                    "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\">" +
                        "<rect x=\"4\" y=\"5\" width=\"16\" height=\"14\" rx=\"2\"/>" +
                        "<circle cx=\"9\" cy=\"10\" r=\"1.3\"/>" +
                        "<path d=\"M5.2 16.4 9.2 12.8 12 15.1 15.3 11.4 18.8 16.4\"/>" +
                    "</svg>" +
                "</span>"
            ).appendTo(convert);
        };

        const loadCatalog = async () => {
            try {
                const res = await n.helper.dao.call("getValue", { key: "navigation_v2" });
                if (res && res.data) {
                    return typeof res.data === "string" ? JSON.parse(res.data) : res.data;
                }
            } catch (e) {
                return null;
            }
            return null;
        };

        const renderTools = async () => {
            const box = n.elm.widgets.tools;
            if (!box || (typeof box.length === "function" ? box.length() < 1 : !box[0])) {
                return;
            }
            box.html("");
            // Always keep the Tools card visible so users can Organize after clearing
            box.removeClass($.cl.hidden);

            const catalog = await loadCatalog();
            const tools = n.helper.catalog.getToolLinks(catalog, n.helper.i18n.getLanguage());

            const headRow = $("<div></div>").addClass("nt-tools-head-row").appendTo(box);
            $("<div></div>")
                .addClass("nt-tools-head")
                .text(n.helper.i18n.get("new_tab_tools_title") || "Tools")
                .appendTo(headRow);
            $("<button></button>")
                .attr({
                    type: "button",
                    title: n.helper.i18n.get("new_tab_tools_organize") || "Organize tools"
                })
                .addClass("nt-tools-edit")
                .text(n.helper.i18n.get("new_tab_folder_organize") || "Organize")
                .appendTo(headRow);

            if (!tools.length) {
                const empty = $("<button></button>")
                    .attr({type: "button"})
                    .addClass("nt-tools-empty")
                    .appendTo(box);
                $("<span></span>")
                    .addClass("nt-tools-empty-title")
                    .text(n.helper.i18n.get("new_tab_tools_empty") || "No tools yet")
                    .appendTo(empty);
                $("<span></span>")
                    .addClass("nt-tools-empty-hint")
                    .text(n.helper.i18n.get("new_tab_tools_empty_hint") || "Organize to add some")
                    .appendTo(empty);
                return;
            }

            const grid = $("<div></div>").addClass("nt-tools-grid").appendTo(box);
            // Four icons stay in view. The rest scroll inside the card.
            tools.forEach((tool, idx) => {
                const toolIcon = (tool.icon && String(tool.icon).indexOf("http") === 0)
                    ? n.helper.util.normalizeRemoteIconUrl(tool.icon)
                    : "";
                const imgAttrs = {
                    alt: tool.title,
                    "data-tool-icon": String(idx),
                    src: toolIcon || "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                };

                const a = $("<a></a>")
                    .attr({ href: tool.url, title: tool.title })
                    .data("href", tool.url);
                a.append($("<img />").attr(imgAttrs));
                a.append($("<span></span>").text(tool.title));
                a.appendTo(grid);

                n.helper.dao.call("getFavicon", {
                    url: tool.url,
                    iconUrl: toolIcon,
                    icon: { size: 32, title: tool.title },
                    query: true
                }).then((response) => {
                    if (!response || !response.img) {
                        return;
                    }
                    const live = grid.find("img[data-tool-icon='" + idx + "']");
                    if (live && live[0]) {
                        live[0].src = response.img;
                    }
                });
            });
        };

        const openToolsEditor = async () => {
            const catalog = await loadCatalog();
            const folder = n.helper.catalog.getToolsFolder(catalog, n.helper.i18n.getLanguage());
            n.helper.popup.create(
                "tools",
                n.helper.i18n.get("new_tab_tools_edit_headline") || "Organize tools",
                folder
            );
        };

        const initEvents = () => {
            n.elm.widgets.memo.on("change blur", "input[data-memo-idx]", () => {
                const inputs = n.elm.widgets.memo.find("input[data-memo-idx]");
                const list = [];
                inputs.forEach((el) => {
                    list.push((el.value || "").trim());
                });
                while (list.length < 3) {
                    list.push("");
                }
                saveMemos(list.slice(0, 3));
            });

            n.elm.widgets.convert.on("click", "button.nt-convert-btn", (e) => {
                e.preventDefault();
                e.stopPropagation();
                n.helper.popup.create(
                    "convert",
                    n.helper.i18n.get("new_tab_convert_title") || "Convert files"
                );
            });

            n.elm.widgets.tools.on("click", "button.nt-tools-edit, button.nt-tools-empty", (e) => {
                e.preventDefault();
                e.stopPropagation();
                openToolsEditor();
            });

            n.elm.widgets.tools.on("click auxclick", "a", (e) => {
                e.preventDefault();
                if (e.button === 0 || e.button === 1) {
                    n.helper.dao.call("openLink", {
                        href: $(e.currentTarget).data("href"),
                        newTab: e.type === "auxclick",
                        position: n.helper.dao.getData("b/newTabPosition"),
                        active: e.type !== "auxclick"
                    });
                }
            });
        };
    };

})(jsu);
