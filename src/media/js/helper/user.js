($ => {
    "use strict";
   
    $.UserHelper = function (ext) {
    	
    	const userInfo={
    		isLogin:null,
    		user:null,
    	};

    	// Last painted avatar. The new tab and the sidebar both read this before user-info returns.
    	const CACHE_KEY = "sidebarUserView";
    	const CACHE_TTL = 10 * 60 * 1000;
    	let memoryUser = null;

    	const viewOf = (user) => {
    		if (!user || !user.avatar) {
    			return null;
    		}
    		return {
    			username: user.username || "",
    			avatar: user.avatar,
    			vipType: user.vipType || 0,
    			vipTypeDesc: user.vipTypeDesc || ""
    		};
    	};

    	const readCache = () => {
    		return new Promise((resolve) => {
    			$.api.storage.local.get([CACHE_KEY], (obj) => {
    				resolve(obj[CACHE_KEY] || null);
    			});
    		});
    	};

    	const writeCache = (user) => {
    		memoryUser = viewOf(user);
    		$.api.storage.local.set({
    			[CACHE_KEY]: { at: +new Date(), user: memoryUser }
    		});
    	};

    	const needLogin=["tool_backup","tool_linkcheck"]

       	this.serverState = ()=>{
        	return new Promise((resolve) => {
	        	ext.helper.dao.call("serverState").then(res=>{
	        		resolve(res);
	        	})
	        });
        }

        /**
         * Build extension manage return URL (hash only, e.g. "#ucenter_basic").
         *
         * @param {string|null} hash
         * @returns {string}
         */
        this.getExtensionReturnUrl = (hash = null) => {
        	const h = (hash && String(hash).charAt(0) === "#") ? String(hash) : "#ucenter";
        	return $.api.runtime.getURL("html/manage.html") + h;
        };

        /**
         * Open site login; background returns this tab to the extension after success.
         *
         * @param {string|null} callback hash, e.g. "#ucenter_basic"
         */
        this.login = (callback=null) =>{
        	const given = callback != null ? String(callback) : "";
        	const returnUrl = /^[a-z][a-z0-9+.-]*:/i.test(given)
        		? given
        		: this.getExtensionReturnUrl(
        			callback != null ? callback : (typeof location !== "undefined" ? location.hash : null)
        		);
        	ext.helper.dao.call("openLogin", {returnUrl: returnUrl});
        }
        
        this.asyUserInfo = ()=>{
    		return new Promise((resolve) => {
    			const outcome = (res) => {
    				if (res && res.code === "ok" && res.data) {
    					return "ok";
    				}
    				if (res && typeof res.code !== "undefined" && res.codeMsg !== "networkFail") {
    					return "out";
    				}
    				return "keep";
    			};
    			const finish = (res, retried) => {
    				const state = outcome(res);
    				if (state === "ok") {
    					userInfo.user = res.data;
    					userInfo.isLogin = true;
    					writeCache(res.data);
    					resolve();
    					return;
    				}
    				if (!retried) {
    					setTimeout(() => {
    						ext.helper.dao.call("userInfo").then((again) => finish(again, true));
    					}, 600);
    					return;
    				}
    				if (state === "out") {
    					userInfo.user = null;
    					userInfo.isLogin = false;
    					writeCache(null);
    				}
    				resolve();
    			};
        		ext.helper.dao.call("userInfo").then((res) => finish(res, false));
        	});
    	}

        /**
         * Paint the header avatar from the last saved view. Does not hit the network.
         */
        this.applyCachedHeader = () => {
        	return readCache().then((bag) => {
        		memoryUser = bag && bag.user ? bag.user : null;
        		if (memoryUser && !userInfo.user) {
        			userInfo.user = memoryUser;
        		}
        		if (bag) {
        			this.applyHeaderUser(memoryUser);
        		}
        	});
        };

        /**
         * Show the cached avatar immediately, then refresh user-info only when the cache is older than 10 minutes.
         */
        this.warmHeader = () => {
        	return readCache().then((bag) => {
        		const fresh = !!(bag && bag.at && (+new Date() - bag.at < CACHE_TTL));
        		memoryUser = bag && bag.user ? bag.user : null;
        		if (memoryUser && !userInfo.user) {
        			userInfo.user = memoryUser;
        		}
        		if (bag) {
        			this.applyHeaderUser(memoryUser);
        		}
        		if (fresh) {
        			return;
        		}
        		return this.asyUserInfo().then(() => {
        			this.applyHeaderUser(this.getUser());
        		});
        	});
        };

        /**
         * @param {object|null} user display fields only
         */
        this.applyHeaderUser = (user) => {
        	if (!ext.elm.header || !ext.elm.header.toolBox) {
        		return;
        	}
        	const ucenter = ext.elm.header.toolBox.find("a[" + $.attr.name + "='ucenter']");
        	if (!ucenter || ucenter.length() === 0) {
        		return;
        	}
        	const img = ucenter.find("> img");
        	const imgNode = img && img[0] ? img[0] : null;
        	if (!user || !user.avatar) {
        		const fallback = $.api.runtime.getURL("media/img/icon/header/ucenter.png");
        		const title = ext.helper.i18n.get("header_toolbox_ucenter");
        		if (ucenter.attr($.attr.title) !== title) {
        			ucenter.attr($.attr.title, title);
        		}
        		if (imgNode && imgNode.getAttribute("src") !== fallback) {
        			img.attr("src", fallback);
        		}
        		ucenter.find("> span." + $.cl.header.notify).remove();
        		return;
        	}
        	if (ext.helper.util.getNoticeFromBall() === ext.helper.i18n.get("not_login_notice")) {
        		ext.helper.util.removeNoticeFromBall();
        	}
        	const nextSrc = this.avatarSrc(user.avatar);
        	const nextTitle = user.username || "";
        	if (ucenter.attr($.attr.title) !== nextTitle) {
        		ucenter.attr($.attr.title, nextTitle);
        	}
        	// Re-setting the same src reloads the image and makes the header icons shake
        	if (imgNode && imgNode.getAttribute("src") !== nextSrc) {
        		img.attr("src", nextSrc);
        	}
        	const badgeType = user.vipType === 1 ? "vip" : (user.vipType > 0 ? "supervip" : "");
        	const badge = ucenter.find("> span." + $.cl.header.notify);
        	if (!badgeType) {
        		badge.remove();
        		return;
        	}
        	if (badge.length() > 0
        		&& badge.attr($.attr.type) === badgeType
        		&& badge.attr($.attr.title) === (user.vipTypeDesc || "")) {
        		return;
        	}
        	badge.remove();
        	$("<span></span>")
        		.attr($.attr.title, user.vipTypeDesc)
        		.attr($.attr.type, badgeType)
        		.addClass($.cl.header.notify)
        		.insertBefore(img);
        };
        
        this.asyLoginInfo = () => {
        	
        	return new Promise((resolve) => {
        		ext.helper.dao.call("isLogin").then((res)=>{
        			
        			if(res && res.codeMsg !== "undefined" && res.codeMsg ==="networkFail"){
        				userInfo.isLogin=false;//网断了认为没有登录
        			}
        			else{
        				userInfo.isLogin=res;
        			}
        			resolve();
        		});
        	});
        }
             	
       	this.resetUserInfo = () =>{
       		
       		userInfo.isLogin=null;
       		userInfo.user=null;
       		memoryUser=null;
       		$.api.storage.local.remove([CACHE_KEY]);
       	}
        
        this.vipType = () => userInfo.user.vipType;
        
        this.isVip = () => userInfo && userInfo.user && userInfo.user.vipType > 0;
        
        this.getUser = ()=> userInfo.user;

        /**
         * Session avatars are sometimes stored as a site path. The new tab cannot load those as-is.
         */
        this.avatarSrc = (src) => {
        	if (!src) {
        		return "";
        	}
        	if (/^https?:\/\//i.test(src) || src.indexOf("data:") === 0) {
        		return src;
        	}
        	const host = ($.opts.website.main.official || "").replace(/\/$/, "");
        	if (src.charAt(0) === "/" && host) {
        		return host + src;
        	}
        	return src;
        };

        this.isLogin = ()=> userInfo.isLogin;
        
        this.needLogin = () => needLogin;
    };
})(jsu);
