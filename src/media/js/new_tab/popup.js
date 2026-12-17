($ => {
    "use strict";

    /**
     * @param {object} n
     * @constructor
     */
    $.PopupHelper = function (n) {

        let elements = {};
        let linkEditor = null;
        // Nested overlays (e.g. Organize from Edit shortcuts) — restore parent on close
        const overlayStack = [];

        /**
         * Creates a new overlay for the given type
         *
         * @param {string} type
         * @param {string} title
         */
        this.create = (type, title, payload) => {
            if (elements && elements.overlay && elements.overlay[0] && elements.overlay[0].isConnected) {
                overlayStack.push({
                    elements: elements,
                    linkEditor: linkEditor
                });
                // Hide parent so its Save/Close cannot peek through or steal hits
                elements.overlay.removeClass($.cl.visible);
            }
            linkEditor = null;
            elements = n.helper.template.overlay(type, title);
            elements.buttonWrapper.children("a." + $.cl.close).text(n.helper.i18n.get("overlay_close"));

            switch (type) {
                case "searchEngine": {
                    handleSearchEngineHtml();
                    break;
                }
                case "wallpaper": {
                    handleWallpaperHtml();
                    break;
                }
                case "convert": {
                    handleConvertHtml();
                    break;
                }
                case "link": {
                    handleGridHtml();
                    break;
                }
                case "folder": {
                    handleFolderHtml(payload);
                    break;
                }
                case "tools": {
                    handleToolsHtml(payload);
                    break;
                }
            }

            initEvents();
        };

        const convertReturnUrl = () => $.api.runtime.getURL("html/new_tab.html") + "#convert";

        /**
         * Open the converter. A signed-out user goes to the site login and returns here.
         */
        this.openConvert = () => {
            const show = () => {
                this.create("convert", n.helper.i18n.get("new_tab_convert_title") || "Convert files");
            };
            if (n.helper.user.getUser() || n.helper.user.isLogin() === true) {
                show();
                return;
            }
            if (n.helper.user.isLogin() === false) {
                n.helper.user.login(convertReturnUrl());
                return;
            }
            n.helper.user.asyLoginInfo().then(() => {
                if (n.helper.user.isLogin() === true) {
                    show();
                } else {
                    n.helper.user.login(convertReturnUrl());
                }
            });
        };

        /**
         * Performs the action of the current overlay
         */
        const performAction = () => {
            switch (elements.modal.attr($.attr.type)) {
                
                case "searchEngine": {
                    updateSearchEngine();
                    break;
                }
                
                case "link":{
                	updateLinks();
                    break;
                }

                case "folder":
                case "tools": {
                    // Persist is wired inside organize handlers (CLOSE / X)
                    break;
                }
            }
        };

        /**
         * Persist shortcut list via grid helper (local + cloud).
         */
        const persistLinks = (links, opts) => {
            if (n.helper.grid && typeof n.helper.grid.persistLinks === "function") {
                return n.helper.grid.persistLinks(links, opts);
            }
            return n.helper.dao.setData({"n/links": links, "u/shortcutsSeeded": false}).then(() => {
                return n.helper.dao.call("saveShortcuts", {links: links}).catch(() => null);
            }).then(() => {
                location.reload(true);
            });
        };

        const cloneFolder = (folder) => {
            try {
                return JSON.parse(JSON.stringify(folder || {}));
            } catch (e) {
                return Object.assign({}, folder || {}, {
                    children: ((folder && folder.children) || []).slice()
                });
            }
        };
        
        /**
         * Initialises the drag&drop functionality for the given link list
         *
         * @param wrapper
         * @param linkSelector
         */
        const initDraggableLinks = (wrapper, linkSelector) => {
            
            let draggedElm = null;

            wrapper.find(linkSelector).attr("draggable", "draggable");
            wrapper.find("li.nt-edit-pin, li." + $.cl.lock).attr("draggable", "false");
            wrapper.off("dragstart").on("dragstart", linkSelector, (e) => {
                if ($(e.currentTarget).hasClass("nt-edit-pin") || $(e.currentTarget).hasClass($.cl.lock)) {
                    e.preventDefault();
                    draggedElm = null;
                    return;
                }
                draggedElm = e.currentTarget;
            });

            wrapper.off("dragenter").on("dragenter", linkSelector, (e) => {
                const row = $(e.currentTarget);
                if (row.hasClass($.cl.lock)) {
                    return;
                }
                if (row.hasClass("nt-edit-pin")) {
                    if (!draggedElm || $(draggedElm).hasClass("nt-edit-folder")) {
                        return;
                    }
                }
                row.addClass($.cl.drag.dragHover);
            });

            wrapper.off("dragover").on("dragover", linkSelector, (e) => { // allow dropping
                e.preventDefault();
            });

            wrapper.off("dragleave").on("dragleave", linkSelector, (e) => {
                $(e.currentTarget).removeClass($.cl.drag.dragHover);
            });

            wrapper.off("dragend").on("dragend", linkSelector, () => {
                wrapper.find(linkSelector).removeClass($.cl.drag.dragHover);
                $.delay().then(() => {
                    draggedElm = null;
                });
            });

            wrapper.off("drop").on("drop", linkSelector, (e) => {
                
                e.preventDefault();
                wrapper.find(linkSelector).removeClass($.cl.drag.dragHover);

                if (!draggedElm || draggedElm === e.currentTarget || $(draggedElm).hasClass("nt-edit-pin") || $(draggedElm).hasClass($.cl.lock) || $(e.currentTarget).hasClass($.cl.lock)) {
                    return;
                }

                const target = $(e.currentTarget);
                const source = $(draggedElm);

                // Drop a link onto a folder row → nest it inside the folder
                if (target.hasClass("nt-edit-folder") && !source.hasClass("nt-edit-folder")) {
                    const kids = (target.data("folder-children") || []).slice();
                    const title = source.attr($.attr.title)
                        || source.find("input[type='checkbox']").attr($.attr.title)
                        || source.children("a").text();
                    const url = source.attr($.attr.href)
                        || source.find("input[type='checkbox']").attr($.attr.href);
                    if (!url) {
                        return;
                    }
                    const norm = n.helper.util.normalizeShortcutUrl;
                    const key = norm(url);
                    const existsAt = kids.findIndex((c) => c && norm(c.url) === key);
                    const child = existsAt >= 0 ? kids.splice(existsAt, 1)[0] : {
                        title: title,
                        url: url,
                        selected: true,
                        fixed: false,
                        remove: false,
                        origin: 0,
                        type: "link",
                        icon: null
                    };
                    kids.unshift(child);
                    target.data("folder-children", kids);
                    target.attr("data-children", JSON.stringify(kids));
                    const label = (target.attr($.attr.title) || "Folder") + " (" + kids.length + ")";
                    target.children("a").text(label);
                    // Pinned copies. Every other folder moves the row.
                    if (!target.hasClass("nt-edit-pin")) {
                        source.remove();
                    }
                    draggedElm = null;
                    return;
                }

                // Pinned stays the first row. A folder dropped on it does not take its place.
                if ($(e.currentTarget).hasClass("nt-edit-pin")) {
                    return;
                }
                // Take the target row's place. The original row shifts back one.
                const parent = e.currentTarget.parentNode;
                parent.insertBefore(draggedElm, e.currentTarget);
                const pinRow = parent.querySelector ? parent.querySelector("li.nt-edit-pin") : null;
                if (pinRow && pinRow !== parent.firstElementChild) {
                    parent.insertBefore(pinRow, parent.firstElementChild);
                }
            });
        };

        /**
         * Closes the overlay
         */
        const closeOverlay = () => {
            if (typeof elements.onCleanup === "function") {
                elements.onCleanup();
                elements.onCleanup = null;
            }
            const closing = elements;
            const hasParent = overlayStack.length > 0;
            // Only signal fully closed when no parent overlay remains
            if (!hasParent) {
                n.helper.util.triggerEvent("overlayClosed");
            }
            if (closing && closing.overlay) {
                closing.overlay.removeClass($.cl.visible);
                $.delay(100).then(() => {
                    if (closing.overlay && closing.overlay[0] && closing.overlay[0].isConnected) {
                        closing.overlay.remove();
                    }
                });
            }

            if (hasParent) {
                const prev = overlayStack.pop();
                elements = prev.elements || {};
                linkEditor = prev.linkEditor || null;
                if (elements.overlay && elements.overlay[0] && elements.overlay[0].isConnected) {
                    elements.overlay.addClass($.cl.visible);
                    try {
                        elements.overlay[0].focus();
                    } catch (err) {
                        // ignore
                    }
                }
            } else {
                elements = {};
                linkEditor = null;
            }
        };


        /**
         * Wallpaper picker. Thumbnails load first; a click applies the full image.
         */
        const handleWallpaperHtml = () => {
            if (elements.overlay[0]) {
                elements.overlay[0].classList.add("nt-wallpaper-overlay");
            }
            const scrollBox = $("<div></div>").addClass($.cl.scrollBox.wrapper).appendTo(elements.modal);
            const grid = $("<div></div>").addClass("nt-wallpaper-grid").appendTo(scrollBox);
            enableWallpaperDrag();

            const paint = (entries, current) => {
                grid.html("");
                (entries || []).forEach((item) => {
                    const btn = $("<button></button>")
                        .attr({type: "button"})
                        .data("full", item.full)
                        .addClass("nt-wallpaper")
                        .appendTo(grid);
                    if (current && current === item.full) {
                        btn.addClass("is-active");
                    }
                    const img = $("<img />").attr({src: item.thumb, alt: ""}).appendTo(btn);
                    img.on("error", () => {
                        if (img.attr("src") !== item.full) {
                            img.attr("src", item.full);
                        }
                    });
                });
                appendCustomWallpaper(current);
            };

            // Paid upload. Same check as the side button; the catalog tiles stay free.
            const appendCustomWallpaper = (current) => {
                const tile = $("<label></label>")
                    .addClass("nt-wallpaper")
                    .addClass("nt-wallpaper-upload")
                    .appendTo(grid);
                const input = $("<input />").attr({type: "file", accept: "image/*"}).appendTo(tile);
                const preview = $("<img />").attr({alt: ""}).appendTo(tile);
                $("<span></span>")
                    .text(n.helper.i18n.get("new_tab_bg_upload_change") || "Upload wallpaper")
                    .appendTo(tile);
                if (current && String(current).indexOf("data:") === 0) {
                    tile.addClass("is-active").addClass("has-image");
                    preview.attr("src", current);
                }
                // null until the membership check returns. A file dialog must open
                // in the click itself, so the answer has to be known before then.
                let wallpaperAllowed = null;
                const plansUrl = () => {
                    const href = n.helper.user.getExtensionReturnUrl("#ucenter_basic");
                    return $.opts.website.main.official + $.opts.website.scope + $.opts.website.servletMain.vip
                        + "?callback=" + encodeURIComponent(href);
                };
                const showCharge = () => {
                    n.helper.subscribe.show("wallpaper", plansUrl());
                };
                n.helper.dao.call("checkFeature", {feature: "wallpaper"}).then((res) => {
                    wallpaperAllowed = !res || !!res.allowed;
                });
                input.on("click", (e) => {
                    if (wallpaperAllowed === true) {
                        return;
                    }
                    e.preventDefault();
                    if (wallpaperAllowed === false) {
                        showCharge();
                        return;
                    }
                    n.helper.dao.call("checkFeature", {feature: "wallpaper"}).then((res) => {
                        wallpaperAllowed = !res || !!res.allowed;
                        if (!wallpaperAllowed) {
                            showCharge();
                        }
                    });
                });
                input.on("change", (e) => {
                    const file = e.currentTarget.files && e.currentTarget.files[0];
                    if (!file) {
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                        const url = ev.target.result;
                        n.setBackground(url);
                        preview.attr("src", url);
                        grid.find(".nt-wallpaper").removeClass("is-active");
                        tile.addClass("is-active").addClass("has-image");
                    };
                    reader.readAsDataURL(file);
                });
            };

            const choices = (res) => {
                if (n.helper.operate && typeof n.helper.operate.wallpaperChoices === "function") {
                    return n.helper.operate.wallpaperChoices(res);
                }
                return [];
            };

            const isPackaged = (url) => {
                const s = String(url || "");
                return s.indexOf("chrome-extension:") === 0
                    || s.indexOf("moz-extension:") === 0
                    || s.indexOf("safari-web-extension:") === 0;
            };

            const remoteCount = (res) => {
                return choices(res).filter((item) => item && item.full && !isPackaged(item.full)).length;
            };

            const paintFrom = (res) => {
                return n.getBackground().then((current) => paint(choices(res), current));
            };

            // Startup cache can miss when the 800ms remote pull times out. Refresh
            // with a longer wait and retry once so the gallery is not left empty.
            const refreshBebeauty = (triesLeft) => {
                return n.helper.dao.call("cacheRemote", {name: "bebeauty", timeout: 5000})
                    .then(() => n.helper.dao.call("getValue", {key: "bebeauty"}))
                    .then((res) => {
                        if (remoteCount(res) > 0 || triesLeft <= 1) {
                            return paintFrom(res);
                        }
                        return refreshBebeauty(triesLeft - 1);
                    })
                    .catch(() => {
                        if (triesLeft <= 1) {
                            return paintFrom(null);
                        }
                        return refreshBebeauty(triesLeft - 1);
                    });
            };

            n.helper.dao.call("getValue", {key: "bebeauty"})
                .then((res) => {
                    return paintFrom(res).then(() => {
                        if (remoteCount(res) > 0) {
                            return null;
                        }
                        return refreshBebeauty(2);
                    });
                })
                .catch(() => refreshBebeauty(2));

            grid.on("click", "button.nt-wallpaper", (e) => {
                e.preventDefault();
                const btn = $(e.currentTarget);
                const full = btn.data("full");
                if (!full) {
                    return;
                }
                grid.find(".nt-wallpaper").removeClass("is-active");
                btn.addClass("is-active");
                n.setBackground(full);
            });
        };

        // Drag the wallpaper picker by its title bar so the page behind stays visible.
        const enableWallpaperDrag = () => {
            const modal = elements.modal[0];
            const frame = elements.overlay[0];
            const doc = frame && frame.contentDocument;
            if (!modal || !doc) {
                return;
            }
            let drag = null;
            const onMove = (e) => {
                if (!drag) {
                    return;
                }
                const x = drag.x + (e.clientX - drag.sx);
                const y = drag.y + (e.clientY - drag.sy);
                modal.style.transform = "translate(" + x + "px," + y + "px)";
            };
            const onUp = () => {
                drag = null;
                doc.removeEventListener("mousemove", onMove);
                doc.removeEventListener("mouseup", onUp);
            };
            elements.modal.children("header").on("mousedown", (e) => {
                if (e.button !== 0 || $(e.target).hasClass($.cl.close)) {
                    return;
                }
                e.preventDefault();
                const view = frame.contentWindow || window;
                const matrix = new DOMMatrix(view.getComputedStyle(modal).transform);
                drag = {sx: e.clientX, sy: e.clientY, x: matrix.m41, y: matrix.m42};
                modal.style.transition = "none";
                doc.addEventListener("mousemove", onMove);
                doc.addEventListener("mouseup", onUp);
            });
        };

        /**
         * File conversion. Categories follow the server relation table.
         * Every tool takes one file, except images merged into one PDF.
         */
        const handleConvertHtml = () => {
            const MAX_BYTES = 10 * 1024 * 1024;
            const MAX_IMAGES = 50;
            const apiBase = $.opts.website.main.official + $.opts.website.scope + $.opts.website.servletMain.convert;
            const tool = (sources, target, label, multiple) => {
                return {sources: sources, target: target, label: label, multiple: !!multiple};
            };
            const catalog = [
                {title: "PDF", tools: [
                    tool(["pdf"], "docx", "Word"),
                    tool(["pdf"], "html", "HTML"),
                    tool(["pdf"], "jpg", "JPG"),
                    tool(["pdf"], "png", "PNG"),
                    tool(["pdf"], "txt", "TXT"),
                    tool(["pdf"], "md", "Markdown"),
                    tool(["pdf"], "xlsx", "Excel"),
                    tool(["pdf"], "pptx", "PowerPoint")
                ]},
                {title: "Word", tools: [
                    tool(["doc", "docx"], "pdf", "PDF"),
                    tool(["doc", "docx"], "html", "HTML"),
                    tool(["doc", "docx"], "txt", "TXT"),
                    tool(["doc", "docx"], "jpg", "JPG"),
                    tool(["doc", "docx"], "png", "PNG"),
                    tool(["doc", "docx"], "md", "Markdown"),
                    tool(["doc", "docx"], "rtf", "RTF")
                ]},
                {title: "Excel", tools: [
                    tool(["xls", "xlsx"], "pdf", "PDF"),
                    tool(["xls", "xlsx"], "csv", "CSV"),
                    tool(["xls", "xlsx"], "jpg", "JPG"),
                    tool(["xls", "xlsx"], "png", "PNG"),
                    tool(["xls", "xlsx"], "html", "HTML")
                ]},
                {title: "PowerPoint", tools: [
                    tool(["ppt", "pptx"], "pdf", "PDF"),
                    tool(["ppt", "pptx"], "jpg", "JPG"),
                    tool(["ppt", "pptx"], "png", "PNG"),
                    tool(["ppt", "pptx"], "html", "HTML")
                ]},
                {titleKey: "new_tab_convert_cat_image", title: "Images", tools: [
                    tool(["jpg", "jpeg", "png"], "pdf", "PDF", true)
                ]},
                {title: "Markdown", tools: [
                    tool(["md", "markdown"], "pdf", "PDF"),
                    tool(["md", "markdown"], "docx", "Word")
                ]},
                {title: "HTML", tools: [
                    tool(["html"], "pdf", "PDF"),
                    tool(["html"], "docx", "Word")
                ]},
                {title: "CSV", tools: [
                    tool(["csv"], "xlsx", "Excel"),
                    tool(["csv"], "html", "HTML"),
                    tool(["csv"], "pdf", "PDF")
                ]},
                {title: "RTF", tools: [
                    tool(["rtf"], "docx", "Word"),
                    tool(["rtf"], "pdf", "PDF"),
                    tool(["rtf"], "html", "HTML"),
                    tool(["rtf"], "txt", "TXT")
                ]},
                {title: "OFD", tools: [
                    tool(["ofd"], "pdf", "PDF")
                ]},
                {titleKey: "new_tab_convert_cat_data", title: "Data", tools: [
                    tool(["xml"], "json", "XML → JSON"),
                    tool(["json"], "xml", "JSON → XML")
                ]}
            ];

            const text = (key, fallback, replaces) => {
                const value = n.helper.i18n.get(key, replaces || []);
                return value || fallback;
            };
            const extOf = (name) => {
                const dot = String(name || "").lastIndexOf(".");
                return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
            };
            const plansUrl = () => {
                const href = n.helper.user.getExtensionReturnUrl("#ucenter_basic");
                return $.opts.website.main.official + $.opts.website.scope + $.opts.website.servletMain.vip
                    + "?callback=" + encodeURIComponent(href);
            };
            let mustSignIn = false;
            const signedOut = () => mustSignIn || (n.helper.user && n.helper.user.isLogin() === false);

            const scrollBox = $("<div></div>").addClass($.cl.scrollBox.wrapper).appendTo(elements.modal);
            const tabs = $("<div></div>").addClass("nt-convert-tabs").appendTo(scrollBox);
            const grid = $("<div></div>").addClass("nt-convert-grid").appendTo(scrollBox);

            const dock = $("<div></div>").addClass("nt-convert-dock").appendTo(elements.modal);
            const picked = $("<div></div>").addClass("nt-convert-picked").appendTo(dock);
            const pickedTitle = $("<strong></strong>").appendTo(picked);
            const pickedFile = $("<span></span>").appendTo(picked);
            const chooseLabel = $("<label></label>").addClass("nt-convert-choose").appendTo(dock);
            const input = $("<input />").attr({type: "file"}).addClass("nt-convert-input").appendTo(chooseLabel);
            const chooseText = $("<span></span>").appendTo(chooseLabel);
            const startBtn = $("<button></button>").attr({type: "button"}).addClass("nt-convert-start").appendTo(dock);
            const downloadBtn = $("<button></button>").attr({type: "button"}).addClass("nt-convert-download").addClass($.cl.hidden).appendTo(dock);
            const status = $("<p></p>").addClass("nt-convert-status").appendTo(dock);

            let selected = null;
            let activeGroup = 0;
            let files = [];
            let pollTimer = null;
            let busy = false;
            let readyUrl = "";
            let readyName = "";

            const setBusy = (on) => {
                busy = on;
                if (on) {
                    elements.modal.addClass("is-busy");
                } else {
                    elements.modal.removeClass("is-busy");
                }
                if (input[0]) {
                    input[0].disabled = on || !selected;
                }
                if (startBtn[0]) {
                    startBtn[0].disabled = on || !selected || !files.length;
                }
            };
            const stopPoll = () => {
                if (pollTimer) {
                    clearTimeout(pollTimer);
                    pollTimer = null;
                }
            };
            elements.onCleanup = stopPoll;

            const groupTitle = (group) => group.titleKey ? text(group.titleKey, group.title) : group.title;
            const paintActions = () => {
                const multi = selected && selected.multiple;
                pickedTitle.text(selected
                    ? (selected.groupTitle + " → " + selected.label)
                    : text("new_tab_convert_pick", "Choose a conversion"));
                pickedFile.text(files.length
                    ? files.map((file) => file.name).join(", ")
                    : text(multi ? "new_tab_convert_images" : "new_tab_convert_one", multi
                        ? "You can pick several images. The order is the PDF page order."
                        : "One file, up to 10 MB."));
                chooseText.text(text(multi ? "new_tab_convert_choose_images" : "new_tab_convert_choose", multi ? "Choose images" : "Choose file"));
                startBtn.text(signedOut()
                    ? text("new_tab_convert_sign_in", "Sign in")
                    : text("new_tab_convert_start", "Convert"));
                if (input[0]) {
                    input[0].disabled = busy || !selected;
                }
                if (busy || !selected) {
                    chooseLabel.addClass("is-off");
                } else {
                    chooseLabel.removeClass("is-off");
                }
                if (startBtn[0]) {
                    startBtn[0].disabled = busy || !selected || (!signedOut() && !files.length);
                }
            };
            const renderFiles = () => {
                readyUrl = "";
                readyName = "";
                downloadBtn.addClass($.cl.hidden);
                paintActions();
            };
            const renderGrid = () => {
                const group = catalog[activeGroup];
                const title = groupTitle(group);
                grid.html("");
                tabs.find("button.nt-convert-tab").forEach((node, index) => {
                    if (index === activeGroup) {
                        $(node).addClass("is-active");
                    } else {
                        $(node).removeClass("is-active");
                    }
                });
                group.tools.forEach((item) => {
                    item.groupTitle = title;
                    const card = $("<button></button>").attr({type: "button"}).addClass("nt-convert-card").appendTo(grid);
                    if (selected === item) {
                        card.addClass("is-active");
                    }
                    $("<strong></strong>").text(item.label).appendTo(card);
                    $("<span></span>").text(item.sources.map((ext) => ext.toUpperCase()).join(" · ")).appendTo(card);
                    card.on("click", () => {
                        selected = item;
                        files = [];
                        stopPoll();
                        setBusy(false);
                        status.text("");
                        input.attr("accept", item.sources.map((ext) => "." + ext).join(","));
                        if (input[0]) {
                            input[0].multiple = !!item.multiple;
                            input[0].value = "";
                        }
                        renderGrid();
                        renderFiles();
                    });
                });
            };
            const showDownload = (task) => {
                readyUrl = $.opts.website.main.official.replace(/\/$/, "") + task.downloadUrl;
                readyName = task.resultName || "";
                status.text(readyName || text("new_tab_convert_download", "Download"));
                downloadBtn.text(text("new_tab_convert_download", "Download")).removeClass($.cl.hidden);
            };
            const withConvertLang = (url) => {
                const lang = n.helper.i18n.getLanguage();
                if (!lang || !url) {
                    return url;
                }
                return url + (url.indexOf("?") >= 0 ? "&" : "?") + "uiLang=" + encodeURIComponent(lang);
            };
            const saveDownload = (url, name) => {
                fetch(withConvertLang(url), {credentials: "include"}).then((res) => {
                    if (!res.ok) {
                        return null;
                    }
                    const header = res.headers.get("Content-Disposition") || "";
                    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
                    let filename = name || "download";
                    if (encoded) {
                        try {
                            filename = decodeURIComponent(encoded[1]);
                        } catch (e) {
                            filename = name || "download";
                        }
                    }
                    return res.blob().then((blob) => ({blob: blob, filename: filename}));
                }).then((file) => {
                    if (!file) {
                        return;
                    }
                    const objectUrl = URL.createObjectURL(file.blob);
                    const link = document.createElement("a");
                    link.href = objectUrl;
                    link.download = file.filename;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
                }).catch(() => {});
            };
            const explain = (body) => {
                const code = body && body.code;
                if (code === 40100) {
                    mustSignIn = true;
                    status.text(text("new_tab_convert_login", "Sign in to convert files."));
                    paintActions();
                    return;
                }
                if (code === 40201) {
                    n.helper.subscribe.show("convert", plansUrl());
                }
                if (code === 40201 || code === 40202) {
                    const times = body.data && body.data.allowTimes;
                    let message = text(
                        "new_tab_convert_limit",
                        "Today's conversion limit is reached." + (times ? " ({1} conversion/day)" : ""),
                        times ? [times] : []
                    );
                    if (!times) {
                        message = message.replace(/\s*[（(][^）)]*\{1\}[^）)]*[）)]/, "");
                    }
                    status.text(message);
                    return;
                }
                if (code === 41001) {
                    status.text(text("new_tab_convert_too_big", "Each file must be 10 MB or smaller."));
                    return;
                }
                if (code === 41007) {
                    status.text(text("new_tab_convert_too_many", "You can convert at most 50 images at once."));
                    return;
                }
                status.text((body && body.message) || text("new_tab_convert_failed", "Conversion failed"));
            };
            const readJson = (res) => {
                if (!res || typeof res.json !== "function") {
                    return Promise.resolve(null);
                }
                return res.json().catch(() => null);
            };
            const callApi = (url, opts, timeout) => {
                return $.fetch(withConvertLang(url), Object.assign({credentials: "include"}, opts), timeout).then(readJson, readJson);
            };
            const watch = (taskId) => {
                const tick = () => {
                    callApi(apiBase + "/task/" + encodeURIComponent(taskId), {method: "GET"}, 10000).then((body) => {
                        if (!body || body.code !== 0) {
                            setBusy(false);
                            explain(body);
                            return;
                        }
                        const task = body.data || {};
                        if (task.status === "QUEUED" || task.status === "PROCESSING") {
                            status.text(text("new_tab_convert_working", "Converting…"));
                            pollTimer = setTimeout(tick, 1000);
                            return;
                        }
                        setBusy(false);
                        if (task.status === "SUCCESS" && task.downloadUrl) {
                            showDownload(task);
                            return;
                        }
                        status.text(task.errorMsg || text("new_tab_convert_failed", "Conversion failed"));
                    });
                };
                tick();
            };

            catalog.forEach((group, index) => {
                const tab = $("<button></button>")
                    .attr({type: "button"})
                    .addClass("nt-convert-tab")
                    .text(groupTitle(group))
                    .appendTo(tabs);
                tab.on("click", () => {
                    activeGroup = index;
                    renderGrid();
                });
            });
            renderGrid();
            input.on("change", (e) => {
                const picked = (e.currentTarget || e.target).files;
                files = Array.prototype.slice.call(picked || []);
                if (!selected || !selected.multiple) {
                    files = files.slice(0, 1);
                }
                status.text("");
                renderFiles();
            });
            startBtn.on("click", () => {
                if (busy) {
                    return;
                }
                if (signedOut()) {
                    n.helper.user.login(convertReturnUrl());
                    return;
                }
                if (!selected || !files.length) {
                    status.text(text("new_tab_convert_empty", "Choose a file first."));
                    return;
                }
                if (files.some((file) => file.size > MAX_BYTES)) {
                    status.text(text("new_tab_convert_too_big", "Each file must be 10 MB or smaller."));
                    return;
                }
                if (selected.multiple && files.length > MAX_IMAGES) {
                    status.text(text("new_tab_convert_too_many", "You can convert at most 50 images at once."));
                    return;
                }
                const sourceExt = extOf(files[0].name);
                const mismatch = files.some((file) => selected.sources.indexOf(extOf(file.name)) < 0);
                if (!sourceExt || mismatch) {
                    status.text(text("new_tab_convert_mismatch", "This file does not match the conversion."));
                    return;
                }
                const convertType = sourceExt + "_to_" + selected.target;
                stopPoll();
                readyUrl = "";
                readyName = "";
                downloadBtn.addClass($.cl.hidden);
                setBusy(true);
                status.text(text("new_tab_convert_working", "Converting…"));
                const form = new FormData();
                files.forEach((file) => form.append("files[]", file));
                callApi(apiBase + "/upload", {method: "POST", body: form}, 60000).then((uploaded) => {
                    if (!uploaded || uploaded.code !== 0 || !uploaded.data) {
                        setBusy(false);
                        explain(uploaded);
                        return;
                    }
                    const ids = uploaded.data.map((item) => item.identification);
                    return callApi(apiBase, {
                        method: "POST",
                        headers: {"Content-Type": "application/json;charset=UTF-8", "Accept": "application/json"},
                        body: JSON.stringify({identifications: ids, convertType: convertType})
                    }, 20000).then((created) => {
                        if (!created || created.code !== 0 || !created.data) {
                            setBusy(false);
                            explain(created);
                            return;
                        }
                        const task = created.data;
                        if (task.status === "SUCCESS" && task.downloadUrl) {
                            setBusy(false);
                            showDownload(task);
                            return;
                        }
                        watch(task.taskId);
                    });
                });
            });
            downloadBtn.on("click", () => {
                if (readyUrl) {
                    saveDownload(readyUrl, readyName);
                }
            });
            paintActions();
        };

        /**
         * 搜索引擎处理
         */
        const handleSearchEngineHtml = () => {
            
            const scrollBox = $("<div></div>").addClass($.cl.scrollBox.wrapper).appendTo(elements.modal);

			//搜索提示
            const searchSuggestionWrapper = $("<div></div>").attr($.attr.name, "searchSuggest").appendTo(scrollBox);

            const suggestLabels = {
                queries: ["new_tab_search_suggest_queries", "Search"],
                bookmarks: ["new_tab_search_suggest_bookmarks", "Bookmark"],
                history: ["new_tab_search_suggest_history", "History"]
            };
            ["queries", "bookmarks", "history"].forEach((name) => {
                const fieldName = "searchSuggest" + n.helper.util.capitalizeFirstLetter(name);
                const checkbox = n.helper.checkbox.get(elements.overlay.find("body"), {
                    [$.attr.name]: fieldName
                }, "checkbox").appendTo(searchSuggestionWrapper);
                const label = suggestLabels[name];

                $("<span></span>").text(n.helper.i18n.get(label[0]) || label[1]).insertAfter(checkbox);

                if (n.helper.dao.getData("n/" + fieldName)) {
                    checkbox.trigger("click");
                }

                checkbox.children("input[type='checkbox']").on("change", (e) => {

                    n.helper.search.setSearchSuggestion(name, e.currentTarget.checked);
                });
            });

            const list = $("<ul></ul>").addClass($.cl.result).appendTo(scrollBox);
            const searchEngines = n.helper.search.getSearchEngineList();
            const currentSearchEngine = n.helper.search.getCurrentSearchEngine();

            Object.entries(searchEngines).forEach(([value, info]) => {
                const entry = $("<li></li>")
                    .append(n.helper.checkbox.get(elements.overlay.find("body"), {
                        [$.attr.name]: "searchEngine",
                        [$.attr.value]: value
                    }, "radio"))
                    .append("<a>" + info.name + "</a>")
                    .appendTo(list);

                if (info.favicon && info.favicon.indexOf("http") !== 0) {
                    $("<img />").attr("src", info.favicon).prependTo(entry.children("a"));
                } else if (info.url) {
                    $("<img />").attr({
                        alt: info.name || "",
                        src: n.helper.util.emptyIcon
                    }).prependTo(entry.children("a"));
                    n.helper.util.loadShortcutIcon(
                        n.helper.dao,
                        {
                            url: info.url,
                            title: value === "custom" ? (info.name || value) : value,
                            iconUrl: info.favicon || ""
                        },
                        () => {
                            const found = entry.find("a img");
                            return found && found[0] ? found[0] : null;
                        }
                    );
                }

                if (currentSearchEngine.name === value) {
                    entry.find("input[" + $.attr.name + "='searchEngine'][" + $.attr.value + "='" + value + "']").parent("div." + $.cl.checkbox.box).trigger("click");
                }
            });

            const customWrapper = $("<ul></ul>").attr($.attr.type, "custom").appendTo(scrollBox);

            if (currentSearchEngine.name === "custom") {
                customWrapper.addClass($.cl.visible);
            }

            const fieldValue = (value) => {
                return (value || "").replace(/'/g, "&#x27;");
            };

            $("<li></li>")
                .append("<label>" + n.helper.i18n.get("new_tab_search_engine_custom_title") + "</label>")
                .append("<input type='text' name='title' value='" + fieldValue(currentSearchEngine.title) + "' />")
                .appendTo(customWrapper);
            $("<li></li>")
                .append("<label>" + n.helper.i18n.get("new_tab_search_engine_custom_url_homepage") + "</label>")
                .append("<input type='text' name='homepage' value='" + fieldValue(currentSearchEngine.homepage) + "' placeholder='https://example.com' />")
                .appendTo(customWrapper);
            $("<li></li>")
                .append("<label>" + n.helper.i18n.get("new_tab_search_engine_custom_url_results") + "</label>")
                .append("<input type='text' name='queryUrl' value='" + fieldValue(currentSearchEngine.queryUrl) + "' placeholder='https://example.com/?q={1}' />")
                .appendTo(customWrapper);

            $("<a></a>").addClass($.cl.confirm.action).text(n.helper.i18n.get("overlay_save")).appendTo(elements.buttonWrapper);
        };
        
        /**
         * A new row sits after Pinned and any locked shortcut. The latest add is first.
         */
        const placeNewEditorRow = (list, entry) => {
            const parent = list && list[0];
            const node = entry && entry[0];
            if (!parent || !node || node.parentNode !== parent) {
                return;
            }
            let anchor = null;
            const rows = parent.children;
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                if (row === node) {
                    continue;
                }
                if (row.classList.contains("nt-edit-pin") || row.classList.contains($.cl.lock)) {
                    anchor = row;
                    continue;
                }
                break;
            }
            const before = anchor ? anchor.nextSibling : parent.firstChild;
            if (before !== node) {
                parent.insertBefore(node, before);
            }
            if (node.scrollIntoView) {
                node.scrollIntoView({block: "nearest"});
            }
        };

        const addEntry = (item,list,insertAfterLocked)=>{

        	// Folder row in the shortcut editor
        	if (item && item.type === "folder") {
        		const childCount = Array.isArray(item.children) ? item.children.length : 0;
        		const entry = $("<li></li>")
        			.addClass("nt-edit-folder")
        			.attr({
        				[$.attr.type]: "folder",
        				[$.attr.title]: item.title || "Folder",
        				[$.attr.origin]: typeof item.origin === "undefined" ? 0 : item.origin,
        				"data-folder-id": item.id || item.categoryId || ""
        			})
        			.data("folder-children", item.children || [])
        			.data("folder-id", item.id || item.categoryId || "")
        			.attr({
        				"data-category": item.categoryId || "",
        				"data-role": item.role || "",
        				"data-locked": item.locked ? "1" : "",
        				"data-pin-seeded": item.pinSeeded ? "1" : "",
        				"data-children": JSON.stringify(item.children || [])
        			})
        			.append(n.helper.checkbox.get(elements.overlay.find("body"), {
        				[$.attr.title]: item.title,
        				[$.attr.href]: "folder:" + (item.id || item.categoryId || item.title),
        				checked: item.selected !== false ? "checked" : false
        			}, "checkbox"))
        			.append($("<a></a>")
        				.addClass("nt-edit-folder-open")
        				.attr({href: "#", title: n.helper.i18n.get("new_tab_folder_organize") || "Organize"})
        				.text((item.title || "Folder") + " (" + childCount + ")"))
        			.appendTo(list);

        		const isPinFolder = item.role === "categoryPin" || String(item.id || "").indexOf("pin:") === 0;
        		if (isPinFolder) {
        			entry.addClass("nt-edit-pin").attr("draggable", "false");
        		}

        		if (!isPinFolder && (item.origin === 0 || !item.hasOwnProperty("origin"))) {
        			const rm = $("<img />")
        				.attr("src", $.api.runtime.getURL("media/img/icon/newtab/icon-remove.png"));
        			entry.addClass($.cl.remove)
        				.append($("<span></span>").append(rm));
        		}
        		if (insertAfterLocked) {
        			placeNewEditorRow(list, entry);
        		}
        		return;
        	}
        	 
        	const entry = $("<li></li>")
                .append(n.helper.checkbox.get(elements.overlay.find("body"), {
                    [$.attr.title]:item.title,
                    [$.attr.href]: item.url,
                    checked: item.selected?"checked":false
                }, "checkbox"))
                .append("<a>" + item.title + "</a>")
                .appendTo(list);
            
            //指明来源
            entry.attr($.attr.origin,item.origin);
            entry.attr($.attr.type, "link");
            if (item.icon && String(item.icon).indexOf("http") === 0) {
            	entry.attr("data-icon", n.helper.util.normalizeRemoteIconUrl(item.icon));
            }
            entry.attr("data-category", item.categoryId || "");
            if (item.id) {
            	entry.attr("data-id", item.id);
            }
            
            //部分内容锁死
            if(item.fixed){
            	
            	const lock=$("<img />")
            	.attr("src", $.api.runtime.getURL("media/img/icon/newtab/icon-lock.png"));
            	
            	entry.find("div[data-type='checkbox']").remove();
            	
            	entry
            	.attr({
            		[$.attr.title]:item.title,
                    [$.attr.href]: item.url,
            	})
            	.addClass($.cl.lock)
            	.prepend(
            		$("<div></div>")
            		.append(lock)
            	);
            }
            
            //===0 或者 兼容过往用户添加的，没有origin的快捷方式
            if(item.origin===0 || !item.hasOwnProperty('origin')){
            	
            	const rm=$("<img />")
            	.attr("src", $.api.runtime.getURL("media/img/icon/newtab/icon-remove.png"))
            	
            	entry
            	.addClass($.cl.remove)
            	.append($("<span></span>")
            	.append(rm));
            	
            }
            
            if (insertAfterLocked) {
            	placeNewEditorRow(list, entry);
            }

            const iconUrl = n.helper.util.remoteIconUrl(item.icon);
            $("<img />").attr({
            	alt: item.title || "",
            	src: n.helper.util.emptyIcon
            }).prependTo(entry.children("a"));
            if (item.url) {
            	n.helper.util.loadShortcutIcon(
            		n.helper.dao,
            		{url: item.url, title: item.title, iconUrl: iconUrl},
            		() => {
            			const live = entry.find("a img");
            			return live && live[0] ? live[0] : null;
            		}
            	);
            }
        }
        
        
        /**
         * The dragged tile takes the target tile's place. The target shifts back one.
         */
        const placeDraggedTile = (dragged, target) => {
            if (!dragged || !target || dragged === target || !target.parentNode) {
                return;
            }
            const parent = target.parentNode;
            const draggedIsAfter = (target.compareDocumentPosition(dragged) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
            parent.insertBefore(dragged, draggedIsAfter ? target : target.nextSibling);
        };

        /**
         * Open a shortcut folder — browse mode, or full organize mode (reorder / eject / add).
         * @param {object} payload folder object, or {folder, organize:true}
         */
        const handleFolderHtml = (payload) => {
            const startOrganize = !!(payload && payload.organize && payload.folder);
            const folder = startOrganize ? payload.folder : payload;
            const working = cloneFolder(folder);
            if (!working.id && working.categoryId) {
                working.id = working.categoryId;
            }
            if (!Array.isArray(working.children)) {
                working.children = [];
            }
            working.type = "folder";

            let editMode = startOrganize;
            let dirty = false;
            let draggedTile = null;
            const pendingEject = []; // children moved back to this tab; applied on CLOSE/X
            let layout = (working.children || []).slice();
            const syncLayout = () => {
                const current = (working.children || []).slice();
                const stillThere = new Set(current);
                const next = current.slice();
                layout.forEach((item, oldAt) => {
                    if (!item || stillThere.has(item)) {
                        return;
                    }
                    let insertAt = next.length;
                    for (let i = oldAt + 1; i < layout.length; i++) {
                        const follower = next.indexOf(layout[i]);
                        if (follower >= 0) {
                            insertAt = follower;
                            break;
                        }
                    }
                    next.splice(insertAt, 0, item);
                });
                layout = next;
            };
            const categories = (n.helper.grid && typeof n.helper.grid.getNavCategories === "function")
                ? n.helper.grid.getNavCategories()
                : [];
            const homeId = (categories[0] && categories[0].id) || "pinned";
            const folderCategory = () => {
                if (working.categoryId) {
                    return working.categoryId;
                }
                const id = String(working.id || "");
                if (id.indexOf("pin:") === 0) {
                    return id.slice(4);
                }
                return homeId;
            };
            const itemCategory = (item) => (item && item.categoryId) || homeId;

            const markDirty = () => {
                dirty = true;
            };

            const scrollBox = $("<div></div>")
                .addClass($.cl.scrollBox.wrapper)
                .addClass("nt-folder-panel")
                .appendTo(elements.modal);

            const tip = $("<p></p>")
                .addClass("nt-folder-tip")
                .appendTo(scrollBox);

            const renameRow = $("<div></div>")
                .addClass("nt-folder-rename")
                .appendTo(scrollBox);
            $("<label></label>")
                .text(n.helper.i18n.get("new_tab_folder_name") || "Folder name")
                .appendTo(renameRow);
            const renameInput = $("<input />")
                .attr({type: "text", name: "folder-title", maxlength: "40"})
                .appendTo(renameRow);
            if (renameInput[0]) {
                renameInput[0].value = working.title || "";
            }

            const grid = $("<div></div>").addClass("nt-folder-grid").appendTo(scrollBox);

            const addPanel = $("<div></div>")
                .addClass("nt-folder-add-panel")
                .appendTo(scrollBox);
            $("<p></p>")
                .addClass("nt-folder-add-label")
                .text(n.helper.i18n.get("new_tab_folder_add_existing") || "Add from this tab")
                .appendTo(addPanel);
            const picker = $("<select></select>")
                .addClass("nt-folder-picker")
                .appendTo(addPanel);
            const addExistingBtn = $("<button></button>")
                .attr({type: "button"})
                .text(n.helper.i18n.get("new_tab_folder_add") || "Add")
                .appendTo(addPanel);
            $("<p></p>")
                .addClass("nt-folder-add-label")
                .text(n.helper.i18n.get("new_tab_folder_add_custom") || "Or add a custom link")
                .appendTo(addPanel);
            const customTitle = $("<input />")
                .attr({type: "text", name: "title", placeholder: n.helper.i18n.get("new_tab_navigation_title") || "Title"})
                .appendTo(addPanel);
            const customUrl = $("<input />")
                .attr({type: "text", name: "url", placeholder: "https://example.com"})
                .appendTo(addPanel);
            const addCustomBtn = $("<button></button>")
                .attr({type: "button"})
                .addClass("nt-folder-add-custom-btn")
                .text(n.helper.i18n.get("new_tab_add_navigation_url") || "Add")
                .appendTo(addPanel);

            // Only Organize/Done — Save removed. Persist+refresh happens on CLOSE / X.
            elements.buttonWrapper.children("a." + $.cl.confirm.action).remove();
            const editBtn = $("<a></a>")
                .addClass("nt-folder-edit-btn")
                .text(n.helper.i18n.get("new_tab_folder_organize") || "Organize")
                .prependTo(elements.buttonWrapper);

            const syncChrome = () => {
                if (editMode) {
                    scrollBox.addClass("is-editing");
                    tip.text(n.helper.i18n.get("new_tab_folder_edit_tip")
                        || "Drag to reorder · × to home · add below · Close to apply · Delete via Setting → Edit shortcuts");
                    editBtn.text(n.helper.i18n.get("new_tab_folder_done") || "Done");
                    renameRow.css("display", "flex");
                    addPanel.css("display", "block");
                } else {
                    scrollBox.removeClass("is-editing");
                    tip.text(n.helper.i18n.get("new_tab_folder_tip")
                        || "Click a site to open it · Organize to edit");
                    editBtn.text(n.helper.i18n.get("new_tab_folder_organize") || "Organize");
                    renameRow.css("display", "none");
                    addPanel.css("display", "none");
                }
            };

            const fillPicker = () => {
                picker.html("");
                $("<option></option>")
                    .attr("value", "")
                    .text(n.helper.i18n.get("new_tab_folder_pick") || "Choose a shortcut…")
                    .appendTo(picker);
                const links = n.helper.dao.getData("n/links") || [];
                const inFolder = new Set((working.children || []).map((c) => {
                    return c && c.url ? n.helper.util.normalizeShortcutUrl(c.url) : "";
                }).filter(Boolean));
                const tabId = folderCategory();
                links.forEach((item) => {
                    if (!item || item.type === "folder" || !item.url || !item.title) {
                        return;
                    }
                    if (itemCategory(item) !== tabId) {
                        return;
                    }
                    if (item.fixed || (item.selected === false)) {
                        return;
                    }
                    const key = n.helper.util.normalizeShortcutUrl(item.url);
                    if (inFolder.has(key)) {
                        return;
                    }
                    $("<option></option>")
                        .attr("value", item.url)
                        .text(item.title)
                        .data("item", item)
                        .appendTo(picker);
                });
            };

            const readOrderFromDom = () => {
                const ordered = [];
                const used = new Set();
                grid.children("a.nt-folder-tile").forEach((elm) => {
                    const node = elm && elm.getAttribute ? elm : (elm && elm[0]);
                    if (!node || !node.getAttribute) {
                        return;
                    }
                    const url = node.getAttribute("data-url") || $(node).data("href") || node.getAttribute("href");
                    const key = n.helper.util.normalizeShortcutUrl(url || "");
                    const match = (working.children || []).find((c) => {
                        if (!c || !c.url || used.has(c)) {
                            return false;
                        }
                        return n.helper.util.normalizeShortcutUrl(c.url) === key;
                    });
                    if (match) {
                        used.add(match);
                        ordered.push(match);
                    }
                });
                (working.children || []).forEach((c) => {
                    if (c && !used.has(c)) {
                        ordered.push(c);
                    }
                });
                working.children = ordered;
                syncLayout();
            };

            const renderTiles = () => {
                grid.html("");
                const kids = (working.children || []).filter((item) => item && item.selected !== false);
                kids.forEach((item, idx) => {
                    // jsu clones on append — set img src (+ data attr) BEFORE any insert
                    const folderIcon = n.helper.util.remoteIconUrl(item.icon);
                    const imgAttrs = {
                        alt: item.title || "",
                        "data-folder-open-icon": String(idx),
                        src: n.helper.util.emptyIcon
                    };

                    const tile = $("<a></a>")
                        .addClass("nt-folder-tile")
                        .attr({
                            href: item.url || "#",
                            title: item.title || "",
                            "data-url": item.url || ""
                        })
                        .data("href", item.url)
                        .attr("draggable", editMode ? "true" : "false");

                    $("<div></div>")
                        .addClass("nt-folder-tile-icon")
                        .append($("<img />").attr(imgAttrs))
                        .appendTo(tile);
                    $("<span></span>").text(item.title || "").appendTo(tile);

                    if (editMode) {
                        const eject = $("<button></button>")
                            .attr({type: "button", title: n.helper.i18n.get("new_tab_folder_eject") || "Move to home"})
                            .addClass("nt-folder-eject")
                            .text("×");
                        eject.appendTo(tile);
                    }
                    tile.appendTo(grid);

                    if (!item.url) {
                        return;
                    }
                    const childIdx = idx;
                    n.helper.util.loadShortcutIcon(
                        n.helper.dao,
                        {url: item.url, title: item.title, iconUrl: folderIcon},
                        () => {
                            const live = grid.find("img[data-folder-open-icon='" + childIdx + "']");
                            return live && live[0] ? live[0] : null;
                        }
                    );
                });
                fillPicker();
            };

            const applyWorkingToStorage = () => {
                if (renameInput[0]) {
                    const name = (renameInput[0].value || "").trim();
                    if (name) {
                        working.title = name;
                    }
                }
                readOrderFromDom();
                working.userManaged = true;
                working.pinSeeded = true;
                if (String(working.id || "").indexOf("pin:") === 0) {
                	working.role = "categoryPin";
                	working.locked = true;
                }
                working.type = "folder";
                working.children = (working.children || []).filter((c) => c && c.url && c.title);
                const links = n.helper.dao.getData("n/links") || [];
                const folderId = working.id || working.categoryId;
                const isPin = !!(working.locked || working.role === "categoryPin");
                const tabId = folderCategory();
                const norm = n.helper.util.normalizeShortcutUrl;
                const childKeys = new Set((working.children || []).map((c) => {
                    return c && c.url ? norm(c.url) : "";
                }).filter(Boolean));

                // Replace this folder in place. Pinned copies stay on the tab.
                // A normal folder still takes the shortcut off the grid.
                const next = [];
                let folderAt = -1;
                links.forEach((item) => {
                    if (!item) {
                        return;
                    }
                    const isThisFolder = item.type === "folder" && (item.id === folderId
                        || (isPin && item.role === "categoryPin" && item.categoryId === working.categoryId));
                    if (isThisFolder) {
                        folderAt = next.length;
                        next.push(working);
                        return;
                    }
                    if (!isPin && item.type !== "folder" && item.url && childKeys.has(norm(item.url))
                        && itemCategory(item) === tabId) {
                        return;
                    }
                    next.push(item);
                });
                if (folderAt < 0) {
                    folderAt = next.length;
                    next.push(working);
                }

                // Released shortcuts return just after this folder, in folder order.
                const released = pendingEject.slice().sort((a, b) => {
                    return layout.indexOf(a) - layout.indexOf(b);
                });
                const block = [];
                released.forEach((item) => {
                    if (!item || !item.url) {
                        return;
                    }
                    const key = norm(item.url);
                    const exists = next.some((row) => {
                        return row && row.type !== "folder" && itemCategory(row) === tabId && norm(row.url) === key;
                    });
                    if (exists || childKeys.has(key)) {
                        return;
                    }
                    const keptOrigin = (item.origin === 1 || item.origin === "1") ? 1 : 0;
                    block.push(Object.assign({}, item, {
                        type: "link",
                        selected: true,
                        fixed: false,
                        categoryId: tabId,
                        origin: keptOrigin
                    }));
                });
                block.forEach((item, index) => {
                    next.splice(folderAt + 1 + index, 0, item);
                });

                closeOverlay();
                return persistLinks(next, {reload: true});
            };

            // CLOSE / top-right X: apply edits + refresh NTP. Browse-only close: no refresh.
            elements.onBeforeClose = () => {
                if (dirty) {
                    applyWorkingToStorage();
                    return;
                }
                closeOverlay();
            };

            grid.on("click auxclick", "a.nt-folder-tile", (e) => {
                if (editMode) {
                    e.preventDefault();
                    return;
                }
                e.preventDefault();
                if (e.button === 0 || e.button === 1) {
                    n.helper.dao.call("openLink", {
                        href: $(e.currentTarget).data("href"),
                        newTab: e.type === "auxclick",
                        position: n.helper.dao.getData("b/newTabPosition"),
                        active: e.type !== "auxclick"
                    });
                    closeOverlay();
                }
            });

            grid.on("click", "button.nt-folder-eject", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const tile = $(e.currentTarget).parent("a.nt-folder-tile");
                const url = tile.data("href");
                const norm = n.helper.util.normalizeShortcutUrl;
                const target = norm(url);
                syncLayout();
                const removed = [];
                working.children = (working.children || []).filter((c) => {
                    if (c && norm(c.url) === target) {
                        removed.push(c);
                        return false;
                    }
                    return true;
                });
                removed.forEach((c) => pendingEject.push(c));
                working.userManaged = true;
                markDirty();
                renderTiles();
            });

            grid.on("dragstart", "a.nt-folder-tile", (e) => {
                if (!editMode) {
                    return;
                }
                draggedTile = e.currentTarget;
                try {
                    e.originalEvent.dataTransfer.effectAllowed = "move";
                } catch (err) {
                    // ignore
                }
            });
            grid.on("dragover", "a.nt-folder-tile", (e) => {
                if (!editMode || !draggedTile) {
                    return;
                }
                e.preventDefault();
                $(e.currentTarget).addClass("nt-drop-target");
            });
            grid.on("dragleave", "a.nt-folder-tile", (e) => {
                $(e.currentTarget).removeClass("nt-drop-target");
            });
            grid.on("drop", "a.nt-folder-tile", (e) => {
                e.preventDefault();
                $(e.currentTarget).removeClass("nt-drop-target");
                if (!editMode || !draggedTile || draggedTile === e.currentTarget) {
                    return;
                }
                placeDraggedTile(draggedTile, e.currentTarget);
                readOrderFromDom();
                markDirty();
                draggedTile = null;
            });
            grid.on("dragend", "a.nt-folder-tile", () => {
                draggedTile = null;
                grid.find("a.nt-folder-tile").removeClass("nt-drop-target");
            });

            renameInput.on("input change", () => {
                markDirty();
            });

            addExistingBtn.on("click", (e) => {
                e.preventDefault();
                const url = picker[0] ? picker[0].value : "";
                if (!url) {
                    return;
                }
                const links = n.helper.dao.getData("n/links") || [];
                const tabId = folderCategory();
                const match = links.find((item) => {
                    return item && item.type !== "folder"
                        && itemCategory(item) === tabId
                        && n.helper.util.normalizeShortcutUrl(item.url)
                        === n.helper.util.normalizeShortcutUrl(url);
                });
                if (!match) {
                    return;
                }
                // Memory-only until CLOSE — then persist + refresh.
                // origin 0: the user placed this here. Catalog merge must not treat it as a
                // dropped child of this folder and dump it back onto the grid tail.
                working.children.push(Object.assign({}, match, {
                    type: "link",
                    selected: true,
                    categoryId: tabId,
                    origin: 0
                }));
                // If it was pending eject, cancel that
                const norm = n.helper.util.normalizeShortcutUrl;
                const key = norm(match.url);
                for (let i = pendingEject.length - 1; i >= 0; i--) {
                    if (pendingEject[i] && norm(pendingEject[i].url) === key) {
                        pendingEject.splice(i, 1);
                    }
                }
                markDirty();
                renderTiles();
            });

            addCustomBtn.on("click", (e) => {
                e.preventDefault();
                const title = customTitle[0] ? (customTitle[0].value || "").trim() : "";
                const url = customUrl[0] ? (customUrl[0].value || "").trim() : "";
                if (!title || !url) {
                    return;
                }
                working.children.push({
                    title: title,
                    url: url,
                    selected: true,
                    fixed: false,
                    remove: false,
                    origin: 0,
                    type: "link",
                    icon: null,
                    categoryId: folderCategory()
                });
                if (customTitle[0]) {
                    customTitle[0].value = "";
                }
                if (customUrl[0]) {
                    customUrl[0].value = "";
                }
                markDirty();
                renderTiles();
            });

            editBtn.on("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (editMode) {
                    // Done = leave organize mode only (no refresh)
                    editMode = false;
                    syncChrome();
                    renderTiles();
                    return;
                }
                editMode = true;
                syncChrome();
                renderTiles();
            });

            syncChrome();
            renderTiles();
        };

        /**
         * Organize the Tools module (Phase B strip) — reorder / remove / add.
         * Persist + NTP refresh only on CLOSE / X when dirty.
         */
        const handleToolsHtml = (folder) => {
            const working = cloneFolder(folder);
            working.id = "tools";
            working.categoryId = "tools";
            working.type = "folder";
            working.module = true;
            working.title = working.title || (n.helper.i18n.get("new_tab_tools_title") || "Tools");
            if (!Array.isArray(working.children)) {
                working.children = [];
            }

            let dirty = false;
            let draggedTile = null;
            const catalogDefaults = [];

            const markDirty = () => {
                dirty = true;
            };

            // Snapshot catalog defaults for "Add from catalog"
            try {
                n.helper.dao.call("getValue", {key: "navigation_v2"}).then((res) => {
                    if (!res || !res.data) {
                        return;
                    }
                    const catalog = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
                    const toolsCat = (catalog.categories || []).find((c) => c && c.id === "tools");
                    (toolsCat && toolsCat.children || []).forEach((c) => {
                        if (c && c.url && c.title) {
                            catalogDefaults.push(Object.assign({}, c, {type: "link"}));
                        }
                    });
                    fillPicker();
                }).catch(() => null);
            } catch (e) {
                //
            }

            const scrollBox = $("<div></div>")
                .addClass($.cl.scrollBox.wrapper)
                .addClass("nt-folder-panel")
                .addClass("is-editing")
                .appendTo(elements.modal);

            $("<p></p>")
                .addClass("nt-folder-tip")
                .text(n.helper.i18n.get("new_tab_tools_edit_tip")
                    || "Drag to reorder · × removes · add below · Close to apply")
                .appendTo(scrollBox);

            const grid = $("<div></div>").addClass("nt-folder-grid").appendTo(scrollBox);

            const addPanel = $("<div></div>")
                .addClass("nt-folder-add-panel")
                .css("display", "block")
                .appendTo(scrollBox);
            $("<p></p>")
                .addClass("nt-folder-add-label")
                .text(n.helper.i18n.get("new_tab_tools_add_catalog") || "Add from catalog")
                .appendTo(addPanel);
            const picker = $("<select></select>")
                .addClass("nt-folder-picker")
                .appendTo(addPanel);
            const addExistingBtn = $("<button></button>")
                .attr({type: "button"})
                .text(n.helper.i18n.get("new_tab_folder_add") || "Add")
                .appendTo(addPanel);
            $("<p></p>")
                .addClass("nt-folder-add-label")
                .text(n.helper.i18n.get("new_tab_folder_add_custom") || "Or add a custom link")
                .appendTo(addPanel);
            const customTitle = $("<input />")
                .attr({type: "text", name: "title", placeholder: n.helper.i18n.get("new_tab_navigation_title") || "Title"})
                .appendTo(addPanel);
            const customUrl = $("<input />")
                .attr({type: "text", name: "url", placeholder: "https://example.com"})
                .appendTo(addPanel);
            const addCustomBtn = $("<button></button>")
                .attr({type: "button"})
                .text(n.helper.i18n.get("new_tab_add_navigation_url") || "Add")
                .appendTo(addPanel);

            elements.buttonWrapper.children("a." + $.cl.confirm.action).remove();

            const fillPicker = () => {
                picker.html("");
                $("<option></option>")
                    .attr("value", "")
                    .text(n.helper.i18n.get("new_tab_folder_pick") || "Choose a shortcut…")
                    .appendTo(picker);
                const inTools = new Set((working.children || []).map((c) => {
                    return c && c.url ? n.helper.util.normalizeShortcutUrl(c.url) : "";
                }).filter(Boolean));
                catalogDefaults.forEach((item) => {
                    const key = n.helper.util.normalizeShortcutUrl(item.url);
                    if (inTools.has(key)) {
                        return;
                    }
                    $("<option></option>")
                        .attr("value", item.url)
                        .text(item.title)
                        .appendTo(picker);
                });
            };

            const readOrderFromDom = () => {
                const ordered = [];
                grid.children("a.nt-folder-tile").forEach((elm) => {
                    const url = $(elm).data("href");
                    const match = (working.children || []).find((c) => c && c.url === url)
                        || (working.children || []).find((c) => {
                            return c && n.helper.util.normalizeShortcutUrl(c.url)
                                === n.helper.util.normalizeShortcutUrl(url);
                        });
                    if (match) {
                        ordered.push(match);
                    }
                });
                working.children = ordered;
            };

            const renderTiles = () => {
                grid.html("");
                (working.children || []).forEach((item, idx) => {
                    if (!item || item.selected === false) {
                        return;
                    }
                    const folderIcon = n.helper.util.remoteIconUrl(item.icon);
                    const imgAttrs = {
                        alt: item.title || "",
                        "data-folder-open-icon": String(idx),
                        src: n.helper.util.emptyIcon
                    };

                    const tile = $("<a></a>")
                        .addClass("nt-folder-tile")
                        .attr({href: item.url || "#", title: item.title || ""})
                        .data("href", item.url)
                        .attr("draggable", "true");

                    $("<div></div>")
                        .addClass("nt-folder-tile-icon")
                        .append($("<img />").attr(imgAttrs))
                        .appendTo(tile);
                    $("<span></span>").text(item.title || "").appendTo(tile);

                    $("<button></button>")
                        .attr({
                            type: "button",
                            title: n.helper.i18n.get("new_tab_tools_remove") || "Remove"
                        })
                        .addClass("nt-folder-eject")
                        .text("×")
                        .appendTo(tile);

                    tile.appendTo(grid);

                    if (!item.url) {
                        return;
                    }
                    const childIdx = idx;
                    n.helper.util.loadShortcutIcon(
                        n.helper.dao,
                        {url: item.url, title: item.title, iconUrl: folderIcon},
                        () => {
                            const live = grid.find("img[data-folder-open-icon='" + childIdx + "']");
                            return live && live[0] ? live[0] : null;
                        }
                    );
                });
                fillPicker();
            };

            const applyWorkingToStorage = () => {
                readOrderFromDom();
                working.userManaged = true;
                working.module = true;
                working.id = "tools";
                working.categoryId = "tools";
                working.type = "folder";
                // Persist exact list (including empty) so catalog cannot revive removals
                working.children = (working.children || []).filter((c) => c && c.url && c.title);
                const links = n.helper.dao.getData("n/links") || [];
                const next = links.filter((item) => {
                    return !(item && item.type === "folder"
                        && (item.id === "tools" || item.categoryId === "tools"));
                });
                next.push(working);
                closeOverlay();
                return persistLinks(next, {reload: true});
            };

            elements.onBeforeClose = () => {
                if (dirty) {
                    applyWorkingToStorage();
                    return;
                }
                closeOverlay();
            };

            grid.on("click", "a.nt-folder-tile", (e) => {
                e.preventDefault();
            });

            grid.on("click", "button.nt-folder-eject", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const url = $(e.currentTarget).parent("a.nt-folder-tile").data("href");
                const norm = n.helper.util.normalizeShortcutUrl;
                const target = norm(url);
                working.children = (working.children || []).filter((c) => {
                    return !(c && norm(c.url) === target);
                });
                working.userManaged = true;
                markDirty();
                renderTiles();
            });

            grid.on("dragstart", "a.nt-folder-tile", (e) => {
                draggedTile = e.currentTarget;
            });
            grid.on("dragover", "a.nt-folder-tile", (e) => {
                if (!draggedTile) {
                    return;
                }
                e.preventDefault();
                $(e.currentTarget).addClass("nt-drop-target");
            });
            grid.on("dragleave", "a.nt-folder-tile", (e) => {
                $(e.currentTarget).removeClass("nt-drop-target");
            });
            grid.on("drop", "a.nt-folder-tile", (e) => {
                e.preventDefault();
                $(e.currentTarget).removeClass("nt-drop-target");
                if (!draggedTile || draggedTile === e.currentTarget) {
                    return;
                }
                placeDraggedTile(draggedTile, e.currentTarget);
                readOrderFromDom();
                markDirty();
                draggedTile = null;
            });
            grid.on("dragend", "a.nt-folder-tile", () => {
                draggedTile = null;
                grid.find("a.nt-folder-tile").removeClass("nt-drop-target");
            });

            addExistingBtn.on("click", (e) => {
                e.preventDefault();
                const url = picker[0] ? picker[0].value : "";
                if (!url) {
                    return;
                }
                const match = catalogDefaults.find((item) => {
                    return item && n.helper.util.normalizeShortcutUrl(item.url)
                        === n.helper.util.normalizeShortcutUrl(url);
                });
                if (!match) {
                    return;
                }
                working.children.push(Object.assign({}, match, {
                    type: "link",
                    selected: true,
                    origin: 0
                }));
                markDirty();
                renderTiles();
            });

            addCustomBtn.on("click", (e) => {
                e.preventDefault();
                const title = customTitle[0] ? (customTitle[0].value || "").trim() : "";
                const url = customUrl[0] ? (customUrl[0].value || "").trim() : "";
                if (!title || !url) {
                    return;
                }
                working.children.push({
                    title: title,
                    url: url,
                    selected: true,
                    fixed: false,
                    remove: false,
                    origin: 0,
                    type: "link",
                    icon: null
                });
                if (customTitle[0]) {
                    customTitle[0].value = "";
                }
                if (customUrl[0]) {
                    customUrl[0].value = "";
                }
                markDirty();
                renderTiles();
            });

            renderTiles();
        };

        /**
         * 快捷方式处理
         */
        const handleGridHtml = () => {
            
            const scrollBox = $("<div></div>").addClass($.cl.scrollBox.wrapper).appendTo(elements.modal);
            
            const categories = (n.helper.grid && typeof n.helper.grid.getNavCategories === "function")
                ? n.helper.grid.getNavCategories()
                : [];
            const homeId = (categories[0] && categories[0].id) || "pinned";
            let editCategoryId = (n.helper.grid && typeof n.helper.grid.getActiveCategoryId === "function"
                    && n.helper.grid.getActiveCategoryId())
                || n.helper.dao.getData("n/activeCategory")
                || homeId;
            if (categories.length && !categories.some((cat) => cat && cat.id === editCategoryId)) {
                editCategoryId = homeId;
            }

            let pages = [];
            try {
                pages = JSON.parse(JSON.stringify(n.helper.dao.getData("n/links") || []));
            } catch (e) {
                pages = (n.helper.dao.getData("n/links") || []).slice();
            }
            n.helper.util.sanitizeShortcutLocks(pages);

            const isToolsItem = (item) => {
                return !!(item && item.type === "folder"
                    && (item.id === "tools" || (item.categoryId === "tools" && item.role !== "categoryPin")));
            };
            const categoryOf = (item) => {
                if (!item || isToolsItem(item)) {
                    return null;
                }
                if (item.role === "categoryPin" || String(item.id || "").indexOf("pin:") === 0) {
                    return item.categoryId || String(item.id || "").replace(/^pin:/, "") || homeId;
                }
                return item.categoryId || homeId;
            };
            const rowsFor = (catId) => {
                const pins = [];
                const rest = [];
                pages.forEach((item) => {
                    if (!item || isToolsItem(item)) {
                        return;
                    }
                    if (categories.length && categoryOf(item) !== catId) {
                        return;
                    }
                    if (item.type === "folder" && (item.role === "categoryPin" || String(item.id || "").indexOf("pin:") === 0)) {
                        pins.push(item);
                    } else {
                        rest.push(item);
                    }
                });
                const fixedRest = [];
                const normalRest = [];
                rest.forEach((item) => {
                    if (item && item.fixed) {
                        fixedRest.push(item);
                    } else {
                        normalRest.push(item);
                    }
                });
                return pins.concat(fixedRest, normalRest);
            };
            const commitCategory = (catId) => {
                const visible = readLinkRows();
                visible.forEach((item) => {
                    if (item.role === "categoryPin" || String(item.id || "").indexOf("pin:") === 0) {
                        item.role = "categoryPin";
                        item.locked = true;
                        item.categoryId = catId;
                        item.id = "pin:" + catId;
                    } else if (categories.length) {
                        item.categoryId = catId;
                    } else if (!item.categoryId) {
                        item.categoryId = homeId;
                    }
                });
                if (!categories.length) {
                    pages = visible.concat(pages.filter(isToolsItem));
                    return;
                }
                const next = [];
                let placed = false;
                pages.forEach((item) => {
                    if (categoryOf(item) === catId) {
                        if (!placed) {
                            visible.forEach((row) => next.push(row));
                            placed = true;
                        }
                        return;
                    }
                    next.push(item);
                });
                if (!placed) {
                    visible.forEach((row) => next.push(row));
                }
                pages = next;
            };

            const catNav = $("<nav></nav>").addClass("nt-edit-cats").appendTo(scrollBox);
            categories.forEach((cat) => {
                const btn = $("<button></button>")
                    .attr({type: "button", "data-category": cat.id});
                n.helper.catalog.fillCategoryTab(btn, cat);
                if (cat.id === editCategoryId) {
                    btn.addClass("is-active");
                }
                btn.appendTo(catNav);
            });

            $("<p></p>")
            .addClass("nt-edit-folder-hint")
            .text(n.helper.i18n.get("new_tab_folder_edit_list_tip")
                || "Scroll down to add shortcuts. Drag to reorder or drop onto a folder. Click a folder name to Organize.")
            .appendTo(scrollBox);

            const list = $("<ul></ul>").addClass($.cl.result).appendTo(scrollBox);
            
            const currentSearchEngine = n.helper.search.getCurrentSearchEngine() || {};
            const defaultTitle = (currentSearchEngine.title || "").replace(/'/g, "&#x27;");
            const defaultUrl = (currentSearchEngine.homepage || "").replace(/'/g, "&#x27;");
            
            //自定义添加
            
            $("<span></span>")
            .addClass($.cl.add)
            .text(n.helper.i18n.get("new_tab_add_new_navigation"))
            .prepend($("<img />").attr("src",$.api.runtime.getURL("media/img/icon/newtab/icon-add.png")))
            .appendTo(scrollBox);

            $("<span></span>")
            .addClass("nt-add-folder")
            .text(n.helper.i18n.get("new_tab_add_folder") || "Add folder")
            .prepend($("<img />").attr("src", $.api.runtime.getURL("media/img/icon/newtab/icon-add.png")))
            .appendTo(scrollBox);

            const fromBookmarksBtn = $("<span></span>")
            .addClass("nt-from-bookmarks")
            .text(n.helper.i18n.get("new_tab_from_bookmarks") || "From bookmarks")
            .prepend($("<img />").attr("src", $.api.runtime.getURL("media/img/icon/newtab/icon-add.png")))
            .appendTo(scrollBox);

            // Bookmark → shortcut picker (covers the edit list while open)
            const IMPORT_CAP = 50; // max tiles (links + folders) per import
            const FOLDER_CHILD_CAP = 50; // max links inside one imported folder tile
            const bmImport = $("<div></div>")
                .addClass("nt-bm-import")
                .appendTo(elements.modal);
            $("<p></p>")
                .addClass("nt-bm-import-tip")
                .text(n.helper.i18n.get("new_tab_from_bookmarks_tip")
                    || "Pick bookmarks or folders. A folder becomes one folder tile (up to 50 links).")
                .appendTo(bmImport);
            const bmTree = $("<div></div>")
                .addClass("nt-bm-import-tree")
                .appendTo(bmImport);
            const bmFooter = $("<div></div>")
                .addClass("nt-bm-import-footer")
                .appendTo(bmImport);
            const bmCancel = $("<button></button>")
                .attr({type: "button"})
                .addClass("nt-bm-import-cancel")
                .text(n.helper.i18n.get("overlay_cancel") || "Cancel")
                .appendTo(bmFooter);
            const bmConfirm = $("<button></button>")
                .attr({type: "button"})
                .addClass("nt-bm-import-confirm")
                .text(n.helper.i18n.get("new_tab_from_bookmarks_add") || "Add selected")
                .appendTo(bmFooter);

            let bmNodeMap = {};
            let bmImportOpen = false;

            const isImportableUrl = (url) => {
                if (!url || typeof url !== "string") {
                    return false;
                }
                const u = url.trim();
                if (!u) {
                    return false;
                }
                return !/^(javascript|data|chrome|edge|about|file):/i.test(u);
            };

            const closeBookmarkImport = () => {
                bmImportOpen = false;
                bmImport.removeClass($.cl.visible);
                elements.modal.removeClass("is-bm-import");
                bmTree.html("");
                bmNodeMap = {};
                elements.onBeforeClose = null;
            };

            const flattenBookmarkLinks = (node) => {
                const kids = [];
                const walk = (item) => {
                    if (!item) {
                        return;
                    }
                    if (item.url !== undefined && item.url !== null) {
                        if (isImportableUrl(item.url)) {
                            kids.push({
                                type: "link",
                                title: (item.title || item.url || "").trim() || item.url,
                                url: item.url,
                                selected: true,
                                fixed: false,
                                remove: false,
                                origin: 0,
                                icon: null
                            });
                        }
                        return;
                    }
                    (item.children || []).forEach(walk);
                };
                (node && node.children ? node.children : []).forEach(walk);
                return kids;
            };

            const gatherExistingUrlKeys = () => {
                const keys = new Set();
                const absorb = (item) => {
                    if (!item) {
                        return;
                    }
                    if (item.type === "folder") {
                        (item.children || []).forEach(absorb);
                        return;
                    }
                    if (item.url) {
                        const key = n.helper.util.normalizeShortcutUrl(item.url);
                        if (key) {
                            keys.add(key);
                        }
                    }
                };
                readLinkRows().forEach(absorb);
                return keys;
            };

            const renderBookmarkTree = (parent, nodes, level) => {
                if (!nodes || !nodes.length) {
                    return;
                }
                const ul = $("<ul></ul>").appendTo(parent);
                nodes.forEach((node) => {
                    if (!node) {
                        return;
                    }
                    bmNodeMap[String(node.id)] = node;
                    const isFolder = node.url === undefined || node.url === null;
                    if (!isFolder && !isImportableUrl(node.url)) {
                        return;
                    }
                    const li = $("<li></li>")
                        .attr({
                            "data-bm-id": node.id,
                            "data-bm-kind": isFolder ? "folder" : "bookmark"
                        })
                        .appendTo(ul);
                    if (isFolder) {
                        li.addClass("is-folder");
                        if (level < 2) {
                            li.addClass("is-open");
                        }
                    }
                    const row = $("<div></div>").addClass("nt-bm-row").appendTo(li);
                    if (isFolder) {
                        $("<button></button>")
                            .attr({type: "button", "aria-label": "Toggle"})
                            .addClass("nt-bm-toggle")
                            .text(level < 2 ? "▾" : "▸")
                            .appendTo(row);
                    } else {
                        $("<span></span>").addClass("nt-bm-spacer").appendTo(row);
                    }
                    // Checkbox alone — folder title is outside so name clicks expand/collapse
                    const check = $("<label></label>").addClass("nt-bm-check").appendTo(row);
                    $("<input />")
                        .attr({type: "checkbox", value: String(node.id)})
                        .appendTo(check);
                    $("<span></span>")
                        .addClass(isFolder ? "nt-bm-folder-label" : "nt-bm-link-label")
                        .text(node.title || (isFolder
                            ? (n.helper.i18n.get("new_tab_folder_default_name") || "Folder")
                            : node.url))
                        .appendTo(row);
                    if (isFolder && node.children && node.children.length) {
                        renderBookmarkTree(li, node.children, level + 1);
                    }
                });
            };

            const toggleBmFolder = (li) => {
                if (!li || !li.length || !li.length()) {
                    return;
                }
                const open = li.hasClass("is-open");
                const toggle = li.children("div.nt-bm-row").children("button.nt-bm-toggle");
                if (open) {
                    li.removeClass("is-open");
                    if (toggle.length() > 0) {
                        toggle.text("▸");
                    }
                } else {
                    li.addClass("is-open");
                    if (toggle.length() > 0) {
                        toggle.text("▾");
                    }
                }
            };

            const openBookmarkImport = () => {
                bmTree.html("");
                bmNodeMap = {};
                bmImport.addClass($.cl.visible);
                elements.modal.addClass("is-bm-import");
                bmImportOpen = true;
                elements.onBeforeClose = () => {
                    if (bmImportOpen) {
                        closeBookmarkImport();
                        return;
                    }
                    closeOverlay();
                };
                $("<p></p>")
                    .addClass("nt-bm-import-loading")
                    .text("…")
                    .appendTo(bmTree);
                n.helper.dao.call("bookmarks", {id: 0}).then((data) => {
                    bmTree.html("");
                    const roots = data && data.bookmarks && data.bookmarks[0]
                        ? (data.bookmarks[0].children || [])
                        : [];
                    if (!roots.length) {
                        $("<p></p>")
                            .addClass("nt-bm-import-empty")
                            .text(n.helper.i18n.get("new_tab_from_bookmarks_empty") || "No bookmarks found")
                            .appendTo(bmTree);
                        return;
                    }
                    renderBookmarkTree(bmTree, roots, 0);
                }).catch(() => {
                    bmTree.html("");
                    $("<p></p>")
                        .addClass("nt-bm-import-empty")
                        .text(n.helper.i18n.get("new_tab_from_bookmarks_empty") || "No bookmarks found")
                        .appendTo(bmTree);
                });
            };

            const applyBookmarkImport = () => {
                const checked = [];
                bmTree.find("input[type='checkbox']").forEach((elm) => {
                    if (elm && elm.checked) {
                        checked.push(String(elm.value));
                    }
                });
                if (!checked.length) {
                    window.alert(n.helper.i18n.get("new_tab_from_bookmarks_none")
                        || "Select at least one bookmark or folder");
                    return;
                }

                const checkedSet = new Set(checked);
                const existingKeys = gatherExistingUrlKeys();
                const listEl = elements.modal.find("ul." + $.cl.result);
                const categoryId = linkEditor ? linkEditor.categoryId : null;
                let added = 0;
                let hitTileCap = false;
                const folderTruncations = [];

                const underCheckedFolder = (node) => {
                    let parentId = node && node.parentId != null ? String(node.parentId) : null;
                    while (parentId && parentId !== "0") {
                        if (checkedSet.has(parentId)) {
                            const parent = bmNodeMap[parentId];
                            if (parent && (parent.url === undefined || parent.url === null)) {
                                return true;
                            }
                        }
                        const parent = bmNodeMap[parentId];
                        parentId = parent && parent.parentId != null ? String(parent.parentId) : null;
                    }
                    return false;
                };

                const tryAddLink = (bm) => {
                    if (!bm || !isImportableUrl(bm.url)) {
                        return;
                    }
                    const key = n.helper.util.normalizeShortcutUrl(bm.url);
                    if (!key || existingKeys.has(key)) {
                        return;
                    }
                    if (added >= IMPORT_CAP) {
                        hitTileCap = true;
                        return;
                    }
                    existingKeys.add(key);
                    addEntry({
                        type: "link",
                        title: (bm.title || bm.url || "").trim() || bm.url,
                        url: bm.url,
                        selected: true,
                        fixed: false,
                        remove: false,
                        origin: 0,
                        categoryId: categoryId,
                        icon: null
                    }, listEl, true);
                    added++;
                };

                const tryAddFolder = (bm) => {
                    if (!bm) {
                        return;
                    }
                    if (added >= IMPORT_CAP) {
                        hitTileCap = true;
                        return;
                    }
                    const seen = new Set();
                    const unique = [];
                    flattenBookmarkLinks(bm).forEach((child) => {
                        const key = n.helper.util.normalizeShortcutUrl(child.url);
                        if (!key || existingKeys.has(key) || seen.has(key)) {
                            return;
                        }
                        seen.add(key);
                        unique.push(child);
                    });
                    if (!unique.length) {
                        return;
                    }
                    const kids = unique.slice(0, FOLDER_CHILD_CAP);
                    kids.forEach((child) => {
                        const key = n.helper.util.normalizeShortcutUrl(child.url);
                        if (key) {
                            existingKeys.add(key);
                        }
                    });
                    const folderTitle = (bm.title || "").trim()
                        || (n.helper.i18n.get("new_tab_folder_default_name") || "Folder");
                    if (unique.length > FOLDER_CHILD_CAP) {
                        folderTruncations.push({
                            title: folderTitle,
                            kept: kids.length,
                            total: unique.length
                        });
                    }
                    addEntry({
                        id: "user-folder-bm-" + bm.id + "-" + Date.now(),
                        type: "folder",
                        title: folderTitle,
                        url: "",
                        selected: true,
                        fixed: false,
                        remove: false,
                        origin: 0,
                        categoryId: categoryId,
                        children: kids
                    }, listEl, true);
                    added++;
                };

                checked.forEach((id) => {
                    if (added >= IMPORT_CAP) {
                        hitTileCap = true;
                        return;
                    }
                    const node = bmNodeMap[id];
                    if (!node) {
                        return;
                    }
                    const isFolder = node.url === undefined || node.url === null;
                    if (underCheckedFolder(node)) {
                        return;
                    }
                    if (isFolder) {
                        tryAddFolder(node);
                    } else {
                        tryAddLink(node);
                    }
                });

                const notices = [];
                if (hitTileCap) {
                    notices.push(n.helper.i18n.get("new_tab_from_bookmarks_cap", [String(IMPORT_CAP)])
                        || ("You can add up to " + IMPORT_CAP + " at a time"));
                }
                if (folderTruncations.length === 1) {
                    const t = folderTruncations[0];
                    notices.push(n.helper.i18n.get("new_tab_from_bookmarks_folder_cap", [
                        String(t.kept),
                        String(t.total),
                        t.title
                    ]) || ("Added " + t.kept + " of " + t.total + " links from \u201c" + t.title + "\u201d."));
                } else if (folderTruncations.length > 1) {
                    notices.push(n.helper.i18n.get("new_tab_from_bookmarks_folder_cap_multi", [
                        String(FOLDER_CHILD_CAP)
                    ]) || ("Some folders were limited to " + FOLDER_CHILD_CAP + " links each."));
                }
                if (notices.length) {
                    window.alert(notices.join("\n"));
                }

                if (added > 0) {
                    initDraggableLinks(
                        elements.modal.find("div." + $.cl.scrollBox.wrapper),
                        "> ul." + $.cl.result + " > li"
                    );
                }
                closeBookmarkImport();
            };

            const fromBookmarksPlansUrl = () => {
                const href = n.helper.user.getExtensionReturnUrl("#ucenter_basic");
                return $.opts.website.main.official + $.opts.website.scope + $.opts.website.servletMain.vip
                    + "?callback=" + encodeURIComponent(href);
            };
            const showFromBookmarksCharge = () => {
                if (n.helper.subscribe && typeof n.helper.subscribe.show === "function") {
                    n.helper.subscribe.show("fromBookmarks", fromBookmarksPlansUrl());
                    return;
                }
                window.alert(n.helper.i18n.get("new_tab_from_bookmarks_vip")
                    || n.helper.i18n.get("new_tab_img_change_sug")
                    || "VIP only");
            };
            const canUseFromBookmarks = () => {
                return !!(n.helper.user && typeof n.helper.user.isVip === "function" && n.helper.user.isVip());
            };
            const refreshFromBookmarksLock = () => {
                if (canUseFromBookmarks()) {
                    fromBookmarksBtn.removeClass("is-locked");
                } else {
                    fromBookmarksBtn.addClass("is-locked");
                }
            };
            refreshFromBookmarksLock();
            if (n.helper.user && typeof n.helper.user.asyLoginInfo === "function") {
                n.helper.user.asyLoginInfo().then(refreshFromBookmarksLock).catch(() => {});
            }
            // Warm subscription cache (server lists fromBookmarks); unlock still requires VIP locally
            n.helper.dao.call("checkFeature", {feature: "fromBookmarks"}).then(refreshFromBookmarksLock).catch(() => {});

            fromBookmarksBtn.on("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const openOrCharge = () => {
                    refreshFromBookmarksLock();
                    if (canUseFromBookmarks()) {
                        openBookmarkImport();
                    } else {
                        showFromBookmarksCharge();
                    }
                };
                n.helper.dao.call("checkFeature", {feature: "fromBookmarks"})
                    .then(openOrCharge)
                    .catch(openOrCharge);
            });
            // Delegate on modal so Save/Close menu cannot steal hits from these controls
            elements.modal.on("click", "button.nt-bm-import-cancel", (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeBookmarkImport();
            });
            elements.modal.on("click", "button.nt-bm-import-confirm", (e) => {
                e.preventDefault();
                e.stopPropagation();
                applyBookmarkImport();
            });
            bmImport.on("click", "li.is-folder > div.nt-bm-row", (e) => {
                const target = e.target;
                if (target && (target.tagName === "INPUT" || $(target).parents("label.nt-bm-check").length() > 0)) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                const li = $(e.currentTarget).parent("li.is-folder");
                toggleBmFolder(li);
            });
            // Bookmark title click toggles its checkbox (title is outside the label)
            bmImport.on("click", "li[data-bm-kind='bookmark'] > div.nt-bm-row > span.nt-bm-link-label", (e) => {
                e.preventDefault();
                const input = $(e.currentTarget).parent("div.nt-bm-row").find("input[type='checkbox']");
                if (input.length() > 0 && input[0]) {
                    input[0].checked = !input[0].checked;
                }
            });
            
            const customWrapper = $("<ul></ul>")
            .attr($.attr.type, "custom")
            .appendTo(scrollBox);

            const addShortcutLabel = () => {
                return n.helper.i18n.get("new_tab_add_navigation_url")
                    || n.helper.i18n.get("overlay_save")
                    || "Add";
            };
            
            $("<li></li>")
                .append("<label>" + (n.helper.i18n.get("new_tab_navigation_title") || "Title") + "</label>")
                .append("<input type='text' name='title' value='" + defaultTitle + "' />")
                .appendTo(customWrapper);
            
            $("<li></li>")
                .append("<label>" + (n.helper.i18n.get("new_tab_navigation_url") || "Link") + "</label>")
                .append("<input type='text' name='url' value='" + defaultUrl + "' placeholder='https://example.com' />")
                .appendTo(customWrapper);

            // Build button without type= in HTML string (jsu clones via innerHTML; keep label resilient)
            const addButton = $("<button></button>")
                .addClass("add-shortcut")
                .attr({
                    type: "button",
                    "data-role": "add-shortcut"
                })
                .text(addShortcutLabel());
                
            $("<li></li>")
                .addClass("favicon-preview")
                .append($("<img />").attr({
                    "src": $.api.runtime.getURL("media/img/icon/newtab/icon-custom.png"),
                    "alt": ""
                }))
                .append(addButton)
                .appendTo(customWrapper);
            
            const paintCategory = () => {
                list.html("");
                rowsFor(editCategoryId).forEach((item) => {
                    addEntry(item, list);
                });
                initDraggableLinks(scrollBox, "> ul." + $.cl.result + " > li");
                catNav.children("button").removeClass("is-active");
                catNav.children("button").forEach((elm) => {
                    const node = elm && elm.getAttribute ? elm : (elm && elm[0]);
                    if (node && node.getAttribute("data-category") === editCategoryId) {
                        $(node).addClass("is-active");
                    }
                });
            };

            linkEditor = {
                get categoryId() {
                    return editCategoryId;
                },
                commit() {
                    commitCategory(editCategoryId);
                },
                pages() {
                    return pages;
                },
                switchCategory(id) {
                    if (!id || id === editCategoryId) {
                        return;
                    }
                    commitCategory(editCategoryId);
                    editCategoryId = id;
                    paintCategory();
                }
            };

            paintCategory();

            $("<a></a>").addClass($.cl.confirm.action).text(n.helper.i18n.get("overlay_save")).appendTo(elements.buttonWrapper);
        };

        /**
         * Returns the currently selectes search engine from the list
         *
         * @returns {string}
         */
        const getSelectedSearchEngine = () => {
            let value = null;
            elements.modal.find(" ul."+$.cl.result+" input[type='checkbox']").forEach((elm) => {
                if (elm.checked) {
                    value = $(elm).attr($.attr.value);
                    return false;
                }
            });
            return value;
        };


        /**
         * Sets the selected search engine and closes the overlay
         */
        const updateSearchEngine = () => {
            
            const value = getSelectedSearchEngine();
            let data={};

            if (value) {
            	
            	const searchEngineCustom = {
                    title: elements.modal.find("input[name='title']")[0].value,
                    homepage: elements.modal.find("input[name='homepage']")[0].value,
                    queryUrl: elements.modal.find("input[name='queryUrl']")[0].value
                }
                n.helper.search.updateSearchEngine(value,searchEngineCustom);
				
				data={
                	"n/searchEngine":value,
                	"n/searchEnginePicked":true,
                	"n/searchEngineCustom":searchEngineCustom,
                }
            }
            
            elements.modal.find("div[data-name='searchSuggest'] > div.checkbox").forEach((elm) => {
            	
            	let name=$(elm).attr($.attr.name);
            	let checked=$(elm).hasClass($.cl.active);
            	data["n/"+name]=checked;
            	
            });

            //存储数据
            n.helper.dao.setData(data).then(()=>{
            	 closeOverlay();
            });
        };
        
        const readLinkRows = () => {
        	const links = [];
            elements.modal.find(" ul."+$.cl.result+" > li").forEach((elm) => {
                
                const row = $(elm);
                const ch = row.find("input[type='checkbox']");
                const img = row.find("a > img");
                const item = {};

                if (row.hasClass("nt-edit-folder") || row.attr($.attr.type) === "folder") {
                    item.type = "folder";
                    item.id = row.attr("data-folder-id") || row.data("folder-id") || ("user-folder-" + Date.now());
                    item.categoryId = row.attr("data-category") || null;
                    item.role = row.attr("data-role") || undefined;
                    item.locked = row.attr("data-locked") === "1" || item.role === "categoryPin";
                    item.pinSeeded = row.attr("data-pin-seeded") === "1" || item.locked;
                    item.title = row.attr($.attr.title) || (ch.length() > 0 ? ch.attr($.attr.title) : "") || "Folder";
                    item.url = "";
                    item.icon = null;
                    let kids = row.data("folder-children");
                    if (!kids || !kids.length) {
                    	try {
                    		kids = JSON.parse(row.attr("data-children") || "[]");
                    	} catch (e) {
                    		kids = [];
                    	}
                    }
                    item.children = kids || [];
                    item.selected = ch.length() > 0 && ch[0].checked ? true : false;
                    item.fixed = !!item.locked;
                    item.remove = false;
                    item.origin = row.attr($.attr.origin) !== null && row.attr($.attr.origin) !== undefined
                        ? parseInt(row.attr($.attr.origin), 10)
                        : 0;
                    if (isNaN(item.origin)) {
                        item.origin = 0;
                    }
                    links.push(item);
                    return;
                }
                
                item.type = "link";
                item.id = row.attr("data-id") || undefined;
                item.categoryId = row.attr("data-category") || null;
                item['title']=row.attr($.attr.title) || ch.attr($.attr.title);
                item['url']=row.attr($.attr.href) || ch.attr($.attr.href);
                item['selected']=row.hasClass($.cl.lock) || (ch.length() > 0 && ch[0].checked) ? true : false;
                item['fixed']=row.hasClass($.cl.lock)?true:false;
                item['remove']=false;
                // The row may show a cached data URL. Keep the catalog http address.
                const storedIcon = row.attr("data-icon");
                const iconSrc = img.length() > 0 ? img.attr("src") : null;
                if (storedIcon && storedIcon.indexOf("http") === 0) {
                	item.icon = storedIcon;
                } else {
                	item.icon = (iconSrc && iconSrc.indexOf("http") === 0) ? iconSrc : null;
                }
                item['origin']=!!row.attr($.attr.origin) ? parseInt(row.attr($.attr.origin)) : 0;
                
                links.push(item);
            });
            return links;
        };

        const updateLinks = () => {
            if (linkEditor) {
                linkEditor.commit();
            }
            const links = linkEditor ? linkEditor.pages() : readLinkRows();
            n.helper.util.sanitizeShortcutLocks(links);
            closeOverlay();
            persistLinks(links, {reload: true});
        };

        /**
         * Open Organize for a folder row from Edit shortcuts (nested overlay).
         */
        const openFolderFromEditRow = (row, titleNode) => {
            if (!row || !row.length || !row.length()) {
                return;
            }
            const launch = (folder) => {
                if (!folder) {
                    return;
                }
                if (!Array.isArray(folder.children)) {
                    folder.children = [];
                }
                n.helper.popup.create("folder", folder.title || "Folder", {
                    folder: folder,
                    organize: true
                });
            };
            if (linkEditor && typeof linkEditor.commit === "function") {
                linkEditor.commit();
            }
            const folderId = row.attr("data-folder-id") || row.data("folder-id") || "";
            let kids = row.data("folder-children");
            if (!kids || !kids.length) {
                try {
                    kids = JSON.parse(row.attr("data-children") || "[]");
                } catch (err) {
                    kids = [];
                }
            }
            const fromRow = {
                id: folderId || ("user-folder-" + Date.now()),
                type: "folder",
                title: row.attr($.attr.title)
                    || ((titleNode && titleNode.textContent) || "").replace(/\s*\(\d+\)\s*$/, "")
                    || "Folder",
                url: "",
                selected: true,
                fixed: row.attr("data-locked") === "1",
                remove: false,
                origin: parseInt(row.attr($.attr.origin), 10) || 0,
                categoryId: row.attr("data-category") || null,
                role: row.attr("data-role") || undefined,
                locked: row.attr("data-locked") === "1",
                pinSeeded: row.attr("data-pin-seeded") === "1",
                children: kids || []
            };
            const pages = linkEditor && typeof linkEditor.pages === "function" ? linkEditor.pages() : null;
            const live = Array.isArray(pages)
                ? pages.find((item) => {
                    return item && item.type === "folder"
                        && (item.id === fromRow.id || item.categoryId === fromRow.id);
                })
                : null;
            const folder = live ? cloneFolder(live) : fromRow;
            const save = Array.isArray(pages)
                ? persistLinks(pages, {reload: false})
                : Promise.resolve();
            Promise.resolve(save).then(() => launch(folder)).catch(() => launch(folder));
        };

        /**
         * Initializes the events for the currently displayed overlay
         */
        const initEvents = () => {
            
            let clickstart = null;
            
            const requestClose = () => {
                if (typeof elements.onBeforeClose === "function") {
                    elements.onBeforeClose();
                    return;
                }
                closeOverlay();
            };

            //close
            elements.overlay.find("body").on("mousedown", (e) => {
                clickstart = e.target;
            }).on("click", (e) => { // close overlay when click outside the modal
                if (e.target.tagName === "BODY" && clickstart.tagName === "BODY") {
                    requestClose();
                }
            });

			//close
            elements.modal.find("a." + $.cl.close).on("click", (e) => { // close overlay by close button / X
                e.preventDefault();
                requestClose();
            });

			// Folder title → Organize; checkbox stays for select/unselect only
            elements.modal.on("click", "li.nt-edit-folder > a.nt-edit-folder-open", (e) => {
                e.preventDefault();
                e.stopPropagation();
                openFolderFromEditRow($(e.currentTarget).parent("li.nt-edit-folder"), e.currentTarget);
            });

			//choose — link rows still toggle via title; folder titles open Organize above
            elements.modal.on("click", "a", (e) => {
                e.preventDefault();
                const elmObj = $(e.currentTarget);
                if (elmObj.hasClass("nt-edit-folder-open")) {
                    return;
                }
                const checkbox = elmObj.prev("div." + $.cl.checkbox.box);

                if (checkbox.length() > 0) {
                    checkbox.trigger("click");
                }

                if (elmObj.hasClass($.cl.confirm.action)) { // perform the action
                    performAction();
                }
            });

			//change listen
            elements.modal.find(" ul."+$.cl.result+" input[type='checkbox']").on("change", () => {
                $.delay().then(() => {
                    const customList = elements.modal.find("ul[" + $.attr.type + "='custom']");
                    if (getSelectedSearchEngine() === "custom") {
                        customList.addClass($.cl.visible);
                    } else {
                        customList.removeClass($.cl.visible);
                    }
                });
            });
            
            //click listen — toggle custom form; always re-apply Add label when shown
            elements.modal.on("click","span."+$.cl.add,() => {
                $.delay().then(() => {
                    const customList = elements.modal.find("ul[" + $.attr.type + "='custom']");
                    if (!customList.hasClass($.cl.visible)) {
                        customList.addClass($.cl.visible);
                        const btn = customList.find("button.add-shortcut, button[data-role='add-shortcut']");
                        if (btn.length() > 0) {
                            const label = n.helper.i18n.get("new_tab_add_navigation_url")
                                || n.helper.i18n.get("overlay_save")
                                || "Add";
                            btn.text(label);
                            if (btn[0]) {
                                btn[0].removeAttribute("disabled");
                            }
                        }
                        scheduleFaviconPreview();
                        const scrollNode = elements.modal.find("div." + $.cl.scrollBox.wrapper)[0];
                        if (scrollNode) {
                            const scrollToEnd = () => {
                                scrollNode.scrollTop = scrollNode.scrollHeight;
                            };
                            scrollToEnd();
                            requestAnimationFrame(scrollToEnd);
                        }
                    } else {
                        customList.removeClass($.cl.visible);
                    }
                });
            });

            // Add empty user folder from Shortcut edit overlay
            elements.modal.on("click", "nav.nt-edit-cats > button", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = e.currentTarget && e.currentTarget.getAttribute
                    ? e.currentTarget.getAttribute("data-category")
                    : "";
                if (linkEditor && id) {
                    linkEditor.switchCategory(id);
                }
            });

            elements.modal.on("click", "span.nt-add-folder", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const title = window.prompt(
                    n.helper.i18n.get("new_tab_folder_name_prompt") || "Folder name",
                    n.helper.i18n.get("new_tab_folder_default_name") || "New folder"
                );
                if (title === null) {
                    return;
                }
                const name = (title || "").trim() || (n.helper.i18n.get("new_tab_folder_default_name") || "New folder");
                const list = elements.modal.find("ul." + $.cl.result);
                addEntry({
                    id: "user-folder-" + Date.now(),
                    type: "folder",
                    title: name,
                    url: "",
                    selected: true,
                    fixed: false,
                    remove: false,
                    origin: 0,
                    categoryId: linkEditor ? linkEditor.categoryId : null,
                    children: []
                }, list, true);
                initDraggableLinks(
                    elements.modal.find("div." + $.cl.scrollBox.wrapper),
                    "> ul." + $.cl.result + " > li"
                );
            });
            
            elements.modal.on("click"," ul > li."+$.cl.remove +" > span",(e) => {
            	
            	$(e.target).parents("li."+$.cl.remove).remove();
            	
            });
            
            //click listen
            elements.modal.on("click","ul[data-type=\"custom\"] > li.favicon-preview > button.add-shortcut",(e) => {
                e.preventDefault();
                e.stopPropagation();

                const btn = e.currentTarget;
                btn.setAttribute("disabled", "disabled");
                
                const titleInput = elements.modal.find("ul[data-type=\"custom\"] > li > input[name='title']")[0];
                const urlInput = elements.modal.find("ul[data-type=\"custom\"] > li > input[name='url']")[0];
                const previewImg = elements.modal.find("ul[data-type=\"custom\"] > li.favicon-preview > img");
                const defaultPreview = $.api.runtime.getURL("media/img/icon/newtab/icon-custom.png");
                
                const customNavigation = {
                    title: titleInput ? titleInput.value : "",
                    url: urlInput ? urlInput.value : "",
                    fixed:false,
                    selected:true,
                    remove:false,
                    origin:0,//本地用户添加
                    categoryId: linkEditor ? linkEditor.categoryId : null,
                    // Do not attach data: icons here — sync storage cannot hold base64 payloads.
                    icon: null
                }
                
                if(customNavigation.title && customNavigation.url){
                	addEntry(customNavigation,elements.modal.find("ul."+$.cl.result), true);
                }

                if (titleInput) {
                    titleInput.value="";
                }
                if (urlInput) {
                    urlInput.value="";
                }
                if (previewImg.length() > 0) {
                    previewImg.attr("src", defaultPreview);
                }

                const label = n.helper.i18n.get("new_tab_add_navigation_url")
                    || n.helper.i18n.get("overlay_save")
                    || "Add";
                btn.textContent = label;
                btn.removeAttribute("disabled");
                
                initDraggableLinks(elements.modal.find("div."+$.cl.scrollBox.wrapper), "> ul."+$.cl.result+" > li");//刷新drag
            });

            // Live favicon preview — debounce input so it updates while typing
            let previewTimer = null;
            let previewReq = 0;
            const refreshFaviconPreview = () => {
                const urlInput = elements.modal.find("ul[data-type=\"custom\"] > li > input[name='url']")[0];
                const titleInput = elements.modal.find("ul[data-type=\"custom\"] > li > input[name='title']")[0];
                const previewImg = elements.modal.find("ul[data-type=\"custom\"] > li.favicon-preview > img");
                if (!urlInput || previewImg.length() === 0) {
                    return;
                }
                const url = (urlInput.value || "").trim();
                const title = (titleInput && titleInput.value) || url;
                const fallbackTitle = title || url || "N";
                const reqId = ++previewReq;
                const target = /^https?:\/\//i.test(url) ? url : (url || "https://local.invalid/");

                n.helper.util.loadShortcutIcon(
                    n.helper.dao,
                    {url: target, title: fallbackTitle},
                    () => reqId === previewReq && previewImg && previewImg[0] ? previewImg[0] : null
                );
            };

            const scheduleFaviconPreview = () => {
                if (previewTimer) {
                    clearTimeout(previewTimer);
                }
                previewTimer = setTimeout(refreshFaviconPreview, 400);
            };

            elements.modal.on("input change blur", "ul[data-type=\"custom\"] > li > input[name='url']", () => {
                scheduleFaviconPreview();
            });
            elements.modal.on("blur", "ul[data-type=\"custom\"] > li > input[name='title']", () => {
                scheduleFaviconPreview();
            });
        };
    };

})(jsu);