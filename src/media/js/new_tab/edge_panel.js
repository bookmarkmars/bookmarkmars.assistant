($ => {
    "use strict";

    /**
     * Magical edge rail on the new tab — hover edge to reveal, click to open Side Panel.
     *
     * @param {object} n
     * @constructor
     */
    $.EdgePanelHelper = function (n) {

        let root = null;
        let rail = null;
        let hit = null;
        let panelPos = "left";
        let openDelay = 0;
        let hitWidth = 3;
        let railWidth = 20;
        let hotTimer = null;
        let coolTimer = null;
        let enteredAt = null;
        let sidePanelOpen = false;
        let ignoreOutsideUntil = 0;
        let reentryLockUntil = 0;
        let guideElm = null;

        const railTitle = () => n.helper.i18n.get("new_tab_bookmark_manage")
            || n.helper.i18n.get("contextmenu_open_helper")
            || "Bookmarks";

        /**
         * @returns {Promise}
         */
        this.init = async () => {
            const data = n.helper.dao.getData([
                "b/panel",
                "b/panelPos",
                "b/openWay",
                "b/showPanelIcon",
                "b/openDelay",
                "a/styles"
            ]);

            initOutsideClose();

            if (["all", "panel"].indexOf(data.openWay) === -1) {
                return;
            }

            panelPos = data.panelPos === "right" ? "right" : "left";
            openDelay = Math.max(0, (+data.openDelay || 0) * 1000);

            hitWidth = Math.max(8, parseInt((data.panel && data.panel.width) || 3, 10) || 3);
            if (n.helper.util && typeof n.helper.util.isWindowed === "function" && n.helper.util.isWindowed()) {
                hitWidth = Math.max(hitWidth, parseInt((data.panel && data.panel.widthWindowed) || 20, 10) || 20);
            }

            const styles = data.styles || n.helper.dao.getData("a/styles") || {};
            railWidth = Math.max(5, parseInt(styles.panelWidth, 10) || 20);

            root = $("<div></div>")
                .addClass("nt-edge-panel")
                .attr({"data-pos": panelPos, role: "presentation"})
                .css({
                    top: "0",
                    height: "100%",
                    width: hitWidth + "px",
                    "--nt-edge-rail-w": railWidth + "px",
                    "--nt-edge-logo-size": (parseInt(styles.panelIconSize, 10) || 15) + "px"
                })
                .appendTo(n.elm.body);

            const title = railTitle();
            rail = $("<button></button>")
                .attr({type: "button", title: title, tabindex: "-1"})
                .addClass("nt-edge-rail")
                .css({width: railWidth + "px"})
                .appendTo(root);

            hit = $("<div></div>")
                .addClass("nt-edge-hit")
                .attr({role: "button", title: title})
                .appendTo(root);

            if (data.showPanelIcon !== false) {
                $("<span></span>").addClass("nt-edge-logo").appendTo(rail);
                $("<span></span>")
                    .addClass("nt-edge-mark")
                    .addClass(panelPos === "right" ? "is-right" : "is-left")
                    .appendTo(rail);
            }

            initRailEvents();
            showEdgeGuide();

            // Reveal after layout settles (same pattern as website magical panel)
            $.delay(50).then(() => {
                if (root) {
                    root.addClass("is-ready");
                }
            });
        };

        this.openSidePanel = () => {
            const sidePanel = $.api.sidePanel;
            if (!sidePanel || typeof sidePanel.open !== "function" || !$.api.windows) {
                return;
            }
            ignoreOutsideUntil = +new Date() + 400;
            sidePanelOpen = true;
            finishEdgeGuide();
            $.api.windows.getCurrent((win) => {
                if (!win || win.id == null || $.api.runtime.lastError) {
                    return;
                }
                Promise.resolve(sidePanel.open({windowId: win.id})).catch(() => null);
            });
        };

        this.closeSidePanel = () => {
            const sidePanel = $.api.sidePanel;
            if (sidePanel && typeof sidePanel.close === "function" && $.api.windows) {
                $.api.windows.getCurrent((win) => {
                    if (!win || win.id == null || $.api.runtime.lastError) {
                        return;
                    }
                    Promise.resolve(sidePanel.close({windowId: win.id}))
                        .then(() => { sidePanelOpen = false; })
                        .catch(() => null);
                });
                return;
            }
            try {
                $.api.runtime.sendMessage({action: "closeSidePanel", reinitialized: null}, () => {
                    $.api.runtime.lastError;
                    sidePanelOpen = false;
                });
            } catch (err) {
                sidePanelOpen = false;
            }
        };

        /** One-time NTP open tip (u/ntEdgeGuideDone); uses existing panel_guide_* locales. */
        const finishEdgeGuide = () => {
            if (guideElm) {
                guideElm.remove();
                guideElm = null;
            }
            if (!n.helper.dao.getData("u/ntEdgeGuideDone")) {
                n.helper.dao.setData({"u/ntEdgeGuideDone": true});
            }
        };

        const showEdgeGuide = () => {
            if (n.helper.dao.getData("u/ntEdgeGuideDone")) {
                return;
            }
            const side = panelPos === "right" ? "right" : "left";
            const text = n.helper.i18n.get(side === "right" ? "panel_guide_right" : "panel_guide_left");
            if (!text) {
                return;
            }
            const icon = $("<span></span>").addClass("icon").html(
                "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" aria-hidden=\"true\">"
                + "<path d=\"M6 3.5l12.5 7.2-5.6 1.4-2.6 5.4L6 3.5z\" fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/>"
                + "</svg>"
            );
            const copy = $("<div></div>").addClass("copy").append($("<p></p>").text(text));
            const card = $("<div></div>").addClass("card");
            if (side === "right") {
                card.append(copy).append(icon);
            } else {
                card.append(icon).append(copy);
            }
            guideElm = $("<div></div>")
                .addClass("nt-edge-guide")
                .attr("data-pos", side)
                .append($("<span></span>").addClass("beam"))
                .append(card)
                .appendTo(n.elm.body);
        };

        const setHot = (on) => {
            if (!root) {
                return;
            }
            if (on) {
                if (coolTimer) {
                    clearTimeout(coolTimer);
                    coolTimer = null;
                }
                root.addClass("is-hot");
                root.css("width", Math.max(hitWidth, railWidth) + "px");
            } else {
                root.removeClass("is-hot");
                root.css("width", hitWidth + "px");
            }
        };

        const clearHotTimer = () => {
            if (hotTimer) {
                clearTimeout(hotTimer);
                hotTimer = null;
            }
        };

        const scheduleCool = () => {
            clearHotTimer();
            enteredAt = null;
            if (coolTimer) {
                return; // already leaving — don't keep resetting while moving into the page
            }
            coolTimer = setTimeout(() => {
                coolTimer = null;
                setHot(false);
                // Brief lock so leaving the rail into the page doesn't immediately re-expand
                reentryLockUntil = +new Date() + 400;
            }, 200);
        };

        /**
         * @param {number} clientX
         * @param {number} clientY
         * @param {boolean} keepHot  wider zone while expanded (hysteresis)
         */
        const inHitZone = (clientX, clientY, keepHot) => {
            if (!root || clientX == null || clientY == null) {
                return false;
            }
            const rect = root[0] ? root[0].getBoundingClientRect() : null;
            if (!rect) {
                return false;
            }
            const activeW = keepHot
                ? Math.max(hitWidth, railWidth) + 28
                : hitWidth;
            if (panelPos === "right") {
                return clientX >= window.innerWidth - activeW
                    && clientX <= window.innerWidth + 2
                    && clientY >= rect.top
                    && clientY <= rect.bottom;
            }
            return clientX >= -2
                && clientX <= activeW
                && clientY >= rect.top
                && clientY <= rect.bottom;
        };

        const initOutsideClose = () => {
            $(document).on("mousedown.ntEdgeOutside", (e) => {
                if (!e.isTrusted || +new Date() < ignoreOutsideUntil) {
                    return;
                }
                if (root && root[0] && root[0].contains(e.target)) {
                    return;
                }
                const canApiClose = $.api.sidePanel && typeof $.api.sidePanel.close === "function";
                if (!canApiClose && !sidePanelOpen) {
                    return;
                }
                this.closeSidePanel();
            });

            if ($.api.sidePanel) {
                if ($.api.sidePanel.onOpened) {
                    $.api.sidePanel.onOpened.addListener(() => { sidePanelOpen = true; });
                }
                if ($.api.sidePanel.onClosed) {
                    $.api.sidePanel.onClosed.addListener(() => { sidePanelOpen = false; });
                }
            }
        };

        const initRailEvents = () => {
            $(document).on("mousemove.ntEdge", (e) => {
                if (!e.isTrusted || !root || !root.hasClass("is-ready")) {
                    return; // ignore until revealed
                }
                const isHot = root.hasClass("is-hot");
                // Stay hot with a wider zone; only the narrow strip can start a new reveal
                if (inHitZone(e.clientX, e.clientY, isHot)) {
                    if (coolTimer) {
                        // Only cancel leave if cursor is back on the enter strip
                        if (inHitZone(e.clientX, e.clientY, false)) {
                            clearTimeout(coolTimer);
                            coolTimer = null;
                        }
                    }
                    if (+new Date() < reentryLockUntil && !isHot) {
                        return;
                    }
                    if (enteredAt == null) {
                        enteredAt = +new Date();
                    }
                    if (!hotTimer && !isHot) {
                        const waited = +new Date() - enteredAt;
                        hotTimer = setTimeout(() => {
                            hotTimer = null;
                            setHot(true);
                        }, Math.max(openDelay - waited, 0));
                    }
                } else if (isHot) {
                    scheduleCool();
                } else {
                    enteredAt = null;
                    clearHotTimer();
                }
            }, {passive: true});

            $(document).on("mouseleave.ntEdge", scheduleCool);

            const openFromEdge = (e) => {
                e.preventDefault();
                e.stopPropagation();
                setHot(true);
                this.openSidePanel();
            };
            hit.on("mousedown", openFromEdge);
            rail.on("mousedown", openFromEdge);
        };
    };

})(jsu);
