import {build} from 'esbuild';import fs from 'node:fs';import {createHash} from 'node:crypto';
const r=await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'iife',target:'es2022',write:false,charset:'ascii',logLevel:'error',legalComments:'none',define:{'import.meta.url':'""'},external:['node:*'],platform:'browser'});
const js=r.outputFiles[0].text.replace(/<\/(script)/gi,'<\\/$1').replace(/<!--/g,'\\x3C!--');
const font=fs.readFileSync('node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2').toString('base64');
const css=`@font-face{font-family:Schibsted;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:400 900}`+fs.readFileSync('src/app.css','utf8');
const hash=createHash('sha256').update(js).digest('base64');
const IMG='';const cspFor=IMG=>`default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data:${IMG}; connect-src 'none'; form-action 'none'; base-uri 'none'`;
const page=(extraCsp,head,extraImg='')=>`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${cspFor(extraImg)}${extraCsp}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><meta name="theme-color" content="#EDF1F6" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#131C2B" media="(prefers-color-scheme: dark)"><title>Where it went</title>${head}<style>${css}</style></head>
<body><div id="app"></div><dialog id="dlg" aria-label="Details"></dialog><div id="toast" role="status"></div><input id="files" type="file" multiple accept=".csv,.ofx,.qfx,.txt,.tsv,.pdf" hidden><input id="bk" type="file" accept=".json" hidden><script>${js}</script></body></html>`;
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist/site',{recursive:true});
// For opening from your computer: one file, nothing else to fetch.
fs.writeFileSync('dist/where-it-went.html',page('','<link rel="icon" href="data:,">'));
// For GitHub Pages: adds the home screen icon and full-screen mode.
fs.writeFileSync('dist/site/index.html',page("; manifest-src 'self'",'<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Where it went"><meta name="apple-mobile-web-app-status-bar-style" content="default">'," 'self'"));
fs.writeFileSync('dist/site/manifest.webmanifest',JSON.stringify({name:'Where it went',short_name:'Where it went',id:'./',start_url:'./',scope:'./',display:'standalone',background_color:'#EDF1F6',theme_color:'#16233B',icons:[{src:'icon-192.png',sizes:'192x192',type:'image/png'},{src:'icon-512.png',sizes:'512x512',type:'image/png'},{src:'icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]},null,1));
for(const f of fs.readdirSync('icons'))fs.copyFileSync('icons/'+f,'dist/site/'+f);
fs.writeFileSync('dist/site/.nojekyll','');
console.log((fs.statSync('dist/where-it-went.html').size/1e6).toFixed(2)+' MB');
