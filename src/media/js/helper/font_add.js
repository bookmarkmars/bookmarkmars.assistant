($ => {
    "use strict";

    /**
     * @param {object} ext
     * @constructor
     */
    $.FontAddHelper = function (ext) {

        // System fonts only — no remote or packaged webfont CSS.
        const defaultFonts = {
            custom: {
                fontWeights: {
                    Thin: 100, ExtraLight: 200, Light: 300, Normal: 400, Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900
                }
            },
            general: {
                name: "Microsoft YaHei",
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 400, Bold: 500, ExtraBold: 500, Black: 500
                }
            },
            fa: {
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 500, Bold: 600, ExtraBold: 600, Black: 600
                }
            },
            ar: {
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 500, Bold: 600, ExtraBold: 600, Black: 600
                }
            },
            he: {
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 500, Bold: 600, ExtraBold: 600, Black: 600
                }
            },
            "zh_CN": {
                name: "Microsoft YaHei",
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 400, Bold: 400, ExtraBold: 500, Black: 500
                }
            },
            "zh_TW": {
                name: "Microsoft JhengHei",
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 400, Bold: 400, ExtraBold: 500, Black: 500
                }
            },
            ja: {
                name: "Yu Gothic",
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 400, Bold: 500, ExtraBold: 500, Black: 500
                }
            },
            ko: {
                name: "Malgun Gothic",
                fontWeights: {
                    Thin: 100, ExtraLight: 100, Light: 100, Normal: 300, Medium: 400, SemiBold: 400, Bold: 500, ExtraBold: 500, Black: 500
                }
            }
        };

        const fontInfo = {
            "default": {},
            "config": {}
        };

        /**
         *
         */
        this.init = () => {
            const styles = ext.helper.dao.getData("a/styles");

            fontInfo["default"] = this.getDefaultFontInfo();
            fontInfo["default"].fontWeights = this.getFontWeights(fontInfo["default"].name);

            styles.fontFamily = (styles.fontFamily || "default").replace(/(^'*)|('*$)/g, "");

            if (styles.fontFamily !== "default" && styles.fontFamily !== fontInfo["default"].name) {
                fontInfo.config = {
                    name: styles.fontFamily,
                    fontWeights: this.getFontWeights(styles.fontFamily)
                };
            } else {
                fontInfo.config = fontInfo["default"];
            }
        };

        /**
         * Returns whether the fontHelpers init method was already executed
         *
         * @returns {boolean}
         */
        this.isLoaded = () => !!(fontInfo["default"].name);

        /**
         * Returns information about the configurated font
         *
         * @param {string} type
         * @returns {object}
         */
        this.getFontInfo = (type = "config") => fontInfo[type];

        /**
         * Returns the font-weights of the given font
         *
         * @param {string} font
         * @returns {object}
         */
        this.getFontWeights = (font) => {
            font = font.replace(/(^'*)|('*$)/g, "");
            const lang = ext.helper.i18n.getLanguage();
            const ret = {};

            if (defaultFonts[lang] && typeof defaultFonts[lang].name === "undefined") {
                defaultFonts[lang].name = defaultFonts.general.name;
            }

            Object.entries(defaultFonts.custom.fontWeights).forEach(([key, val]) => {
                if (defaultFonts[lang] && defaultFonts[lang].fontWeights && defaultFonts[lang].fontWeights[key] && defaultFonts[lang].name === font) {
                    val = defaultFonts[lang].fontWeights[key];
                } else if (defaultFonts.general.fontWeights[key] && defaultFonts.general.name === font) {
                    val = defaultFonts.general.fontWeights[key];
                }

                ret["fontWeight" + key] = val;
            });

            return ret;
        };

        this.getDefaultFontFamily = () => {
            const info = this.getDefaultFontInfo();
            return (info && info.name) || defaultFonts.general.name;
        };

        /**
         * No packaged webfont CSS — system fonts only.
         *
         * @param {jsu} context
         * @param {string} type
         */
        this.addStylesheet = (context, type = "config") => {
        };

        /**
         * Initialises the information about the default font
         *
         * @returns {object}
         */
        this.getDefaultFontInfo = () => {
            const lang = ext.helper.i18n.getLanguage();

            if (defaultFonts[lang] && defaultFonts[lang].name) {
                return Object.assign({}, defaultFonts[lang]);
            }
            return Object.assign({}, defaultFonts.general);
        };
    };

})(jsu);
