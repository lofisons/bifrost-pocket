// The first frame in the colours chosen on this device (lofisounds 2.0.5): the
// light or dark the system says, painted in the scheme kept under
// "lofisons-scheme" (lofisons' own theme when there is none), before the page
// is drawn. The line below is lofisounds' FIRST_PAINT as it is, a test checks
// it (ui/src/lib/scheme.test.mjs); lib/scheme.ts follows the system from then on.
(function(){var r=document.documentElement,d=matchMedia("(prefers-color-scheme: dark)").matches,p=null;try{var k=JSON.parse(localStorage.getItem("lofisons-scheme")||"null");p=k&&k[d?"dark":"light"]}catch(e){}p=p||{dark:d,tokens:null};var t=p.tokens||{};for(var n in t)r.style.setProperty(n==="color-scheme"?n:"--"+n,t[n]);if(!p.tokens)r.style.setProperty("color-scheme",p.dark?"dark":"light");r.classList.toggle("dark",p.dark);r.classList.toggle("light",!p.dark)})();
// the browser's bar in the scheme's ground (lofisons' own is in index.html)
(function(){try{var k=JSON.parse(localStorage.getItem("lofisons-scheme")||"null"),p=k&&k[matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"],b=p&&p.tokens&&p.tokens.background;if(b)document.querySelectorAll("meta[name=theme-color]").forEach(function(e){e.content=b})}catch(e){}})();
