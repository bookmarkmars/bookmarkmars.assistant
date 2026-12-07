($ => {
    "use strict";

    $.OperateHelper = function (n) {

        const LOCAL_WALLPAPERS = () => [1, 2, 3].map((i) =>
            $.api.runtime.getURL("media/img/manage/bg-free-" + i + ".jpg")
        );

        /**
         *
         * @returns {Promise}
         */
        this.init = async () => {

            const tools = $("<div></div>").addClass("nt-tools").appendTo(n.elm.body);

        	$("<a></a>").attr($.attr.title,n.helper.i18n.get("new_tab_setting")).addClass($.cl.newtab.setting).appendTo(tools);
            
            $("<a></a>").attr($.attr.title,n.helper.i18n.get("new_tab_bg_server_change")).addClass($.cl.newtab.imgChange).appendTo(tools);
            
            $("<a></a>").attr($.attr.title,n.helper.i18n.get("new_tab_link_edit")).addClass($.cl.newtab.linkChange).appendTo(tools);
            
            initEvent(tools);
        };
        
        const initEvent = (tools)=>{
        	
        	initSetting(tools);
        	
        	initSearchConfig();
            
            initBgChange(tools);
            
            initLinkChange(tools);
        }
        
        const initSetting = (tools)=>{
            // Bind directly on the button (no delegation) — more reliable with mask icons
        	tools.find("a."+$.cl.newtab.setting).on("click",(e) => {
        		
        		e.preventDefault();
        		e.stopPropagation();
                
                const obj=$(e.currentTarget);
                const items=[$.cl.newtab.imgChange,$.cl.newtab.linkChange];
                
                if(!obj.hasClass($.cl.active)){
                	obj.addClass($.cl.active);
                	items.forEach(cl=>{
                		tools.find("a."+cl).css("display","block");
                	});
                }else{
                	obj.removeClass($.cl.active);
                	items.forEach(cl=>{
                		tools.find("a."+cl).css("display","none");
                	});
                }
        	});
        }
        
        const initLinkChange = (tools)=>{
        	tools.find("a."+$.cl.newtab.linkChange).on("click",(e) => {
        		e.preventDefault();
        		e.stopPropagation();
                n.helper.popup.create("link", n.helper.i18n.get("new_tab_link_edit_headline"));
        	});
        }
        
        const parseBebeauty = (text) => {
        	if (!text || typeof text !== "string") {
        		return null;
        	}
        	try {
        		return JSON.parse(text);
        	} catch (err) {
        		try {
        			return JSON.parse(text.replace(/,\s*([}\]])/g, "$1"));
        		} catch (err2) {
        			return null;
        		}
        	}
        };

        const bebeautyPics = (res) => {
        	if (!res) {
        		return [];
        	}
        	let payload = res;
        	if (typeof res.data === "string") {
        		payload = parseBebeauty(res.data) || res;
        	} else if (res.data && typeof res.data === "object") {
        		payload = res.data;
        	}
        	let pics = Array.isArray(payload.pics) ? payload.pics : [];
        	if (!pics.length && typeof res.data === "string") {
        		pics = res.data.match(/https?:\/\/[^"'\s,\]]+/g) || [];
        	}
        	return pics.filter((url) => !!url);
        };

        // Remote files live in /bebeauty/. Small copies live in /bebeauty/thumbnail/.
        const wallpaperThumb = (url) => {
        	if (!url || url.indexOf("/bebeauty/thumbnail/") !== -1) {
        		return url;
        	}
        	return String(url).replace(/\/bebeauty\/([^/?#]+)(\?.*)?$/, "/bebeauty/thumbnail/$1$2");
        };

        /**
         * Local defaults first, then every remote picture.
         * thumb is what the picker shows; full is applied after a click.
         *
         * @param {object} res
         * @returns {Array<{full: string, thumb: string}>}
         */
        this.wallpaperChoices = (res) => {
        	const seen = new Set();
        	const list = [];
        	const push = (full, thumb) => {
        		if (!full || seen.has(full)) {
        			return;
        		}
        		seen.add(full);
        		list.push({full: full, thumb: thumb || full});
        	};
        	LOCAL_WALLPAPERS().forEach((url) => push(url, url));
        	bebeautyPics(res).forEach((url) => push(url, wallpaperThumb(url)));
        	return list;
        };

        const initBgChange = (tools)=>{
        	
        	tools.find("a."+$.cl.newtab.imgChange).on("click",(e) => {
                
                e.preventDefault();
                e.stopPropagation();

            	n.helper.popup.create(
            		"wallpaper",
            		n.helper.i18n.get("new_tab_bg_server_change")
            	);
            });
        }

        /**
         * Initialises the edit button for the search engine and the dropdown to show/hide the search field
         */
        const initSearchConfig = () => {

            n.elm.search.engine.on("click",(e) => {
                e.preventDefault();
                e.stopPropagation();
                n.helper.popup.create("searchEngine", n.helper.i18n.get("new_tab_search_engine_headline"));
            });
        };
    };

})(jsu);
