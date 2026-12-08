($ => {
    "use strict";

    $.AboutHelper = function (s) {

        const ALLOWED = {
            div: ["class"],
            h1: ["class"],
            h2: ["class"],
            h3: ["class"],
            p: ["class"],
            span: ["class"],
            ul: ["class"],
            ol: ["class"],
            li: ["class"],
            br: [],
            strong: [],
            em: [],
            b: [],
            i: [],
            a: ["href", "title"],
            img: ["src", "alt"]
        };

        const DROP = {
            script: true,
            style: true,
            iframe: true,
            object: true,
            embed: true,
            link: true,
            meta: true,
            base: true,
            updateno: true
        };

        /**
         * The intro is remote text. Rebuild it with local DOM calls so a script,
         * event handler, or javascript: URL from the server cannot run.
         */
        const sanitizeIntro = (html) => {
            const parsed = new DOMParser().parseFromString(String(html || ""), "text/html");
            const root = document.createElement("div");

            const safeUrl = (value, kind) => {
                const url = String(value || "").replace(/[\u0000-\u001f\s]+/g, "").trim();
                if (kind === "href" && (url.indexOf("/") === 0 || url.indexOf("https://") === 0 || url.indexOf("http://") === 0 || url.indexOf("mailto:") === 0)) {
                    return url;
                }
                if (kind === "src" && (url.indexOf("https://") === 0 || url.indexOf("http://") === 0)) {
                    return url;
                }
                return "";
            };

            const copy = (src, dest) => {
                src.childNodes.forEach((node) => {
                    if (node.nodeType === 3) {
                        dest.appendChild(document.createTextNode(node.textContent));
                        return;
                    }
                    if (node.nodeType !== 1) {
                        return;
                    }
                    const tag = node.tagName.toLowerCase();
                    if (DROP[tag]) {
                        return;
                    }
                    const attrs = ALLOWED[tag];
                    if (!attrs) {
                        copy(node, dest);
                        return;
                    }
                    const el = document.createElement(tag);
                    attrs.forEach((name) => {
                        const raw = node.getAttribute(name);
                        if (raw == null) {
                            return;
                        }
                        if (name === "class") {
                            const cls = raw.replace(/[^a-zA-Z0-9_\-\s]/g, "").trim();
                            if (cls) {
                                el.setAttribute("class", cls);
                            }
                            return;
                        }
                        if (name === "href" || name === "src") {
                            const url = safeUrl(raw, name);
                            if (url) {
                                el.setAttribute(name, url);
                            }
                            return;
                        }
                        el.setAttribute(name, raw.replace(/[<>"']/g, ""));
                    });
                    if (tag === "a" || tag === "img") {
                        const needed = tag === "a" ? "href" : "src";
                        if (!el.getAttribute(needed)) {
                            copy(node, dest);
                            return;
                        }
                    }
                    if (tag === "a") {
                        el.setAttribute("rel", "noopener noreferrer");
                    }
                    dest.appendChild(el);
                    copy(node, el);
                });
            };

            copy(parsed.body, root);
            return root;
        };

        const showIntro = (content) => {
            const safe = sanitizeIntro(content);
            s.elm.about.html("");
            s.elm.about.forEach((node) => {
                while (safe.firstChild) {
                    node.appendChild(safe.firstChild);
                }
            });
        };

        this.init = () => {

			intro().then((content)=>{

				if(content){
					showIntro(content);
				}
				return Promise.resolve();
			}).then(()=>{
				blockWebsite().then((list)=>{

					if(list && list.length > 0){
						const blacklist=$("<div></div>").addClass("blacklist");
						list.forEach((url)=>{
							blacklist.append($("<p></p>").append($("<span></span>").text(url)))
						});

						$("<div></div>")
						.addClass("row")
						.append("<h1>"+s.helper.i18n.get("about_bookmarkmars_blacklist_pub")+"</h1>")
						.append(blacklist)
						.appendTo(s.elm.about);
					}
				})
			})
        };

        const intro=()=>{

        	return new Promise((resolve) => {
        		s.helper.dao.call("bookmarkmarsIntro").then((res)=>{
					if(res && res.codeMsg !== "networkFail" && res.content){
						resolve(res.content);
						return;
					}
					resolve(null);
				});
        	});
        }

        const blockWebsite = () =>{

        	return new Promise((resolve) => {
	        	s.helper.dao.call("getValue",{key:"blacklist"})
	            .then((res)=>{
	            	resolve(res&&res.list?res.list:null);
	            });
	        });
        }
    };

})(jsu);
