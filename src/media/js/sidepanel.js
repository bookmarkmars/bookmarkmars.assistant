($ => {
    "use strict";

    const Sidepanel = function () {

        /**
         * Constructor
         */
        this.run = async () => {
            // Fallback close path for Chrome < 141 (no sidePanel.close)
            if ($.api.runtime && $.api.runtime.onMessage) {
                $.api.runtime.onMessage.addListener((message) => {
                    if (message && message.action === "closeSidePanel") {
                        window.close();
                    }
                });
            }
            loadSidebar();
        };


        /**
         * Injects the scripts and stylesheets to load the sidebar
         *
         * @returns {Promise}
         */
        const loadSidebar = () => {
            
            return new Promise((resolve) => {
                
                $("[" + $.attr.type + "='"+$.attr.script+"']").remove();

                $.opts.manifest.content_scripts[0].css.forEach((css) => {
                    $("<link />").attr({
                        href: $.api.runtime.getURL(css),
                        type: "text/css",
                        rel: "stylesheet",
                        [$.attr.type]: $.attr.script
                    }).appendTo("head");
                });

                const loadJs = (i = 0) => {
                    
                    let js = $.opts.manifest.content_scripts[0].js[i];

                    if (typeof js !== "undefined") {
                        const script = document.createElement("script");
                        document.head.appendChild(script);
                        script.onload = () => loadJs(i + 1); // load one after another
                        if (!js.includes("://")) {
                            js = "/" + js;
                        }
                        script.src = js;
                        $(script).attr($.attr.type,$.attr.script);
                    } else {
                        resolve();
                    }
                };

                loadJs();
            });
        };
    };

    new Sidepanel().run();
})(jsu);