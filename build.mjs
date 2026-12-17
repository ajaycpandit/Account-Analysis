import {build} from 'esbuild';import fs from 'node:fs';import {createHash} from 'node:crypto';
const r=await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'iife',target:'es2022',write:false,charset:'ascii',logLevel:'error',legalComments:'none',define:{'import.meta.url':'""'},external:['node:*'],platform:'browser'});
const js=r.outputFiles[0].text.replace(/<\/(script)/gi,'<\\/$1').replace(/<!--/g,'\\x3C!--');
const font=fs.readFileSync('node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2').toString('base64');
const css=`@font-face{font-family:Schibsted;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:400 900}`+fs.readFileSync('src/app.css','utf8');
const hash=createHash('sha256').update(js).digest('base64');
const csp=`default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`;
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/where-it-went.html',`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><title>Where it went</title><link rel="icon" href="data:,"><style>${css}</style></head>
<body><div id="app"></div><dialog id="dlg" aria-label="Details"></dialog><div id="toast" role="status"></div><input id="files" type="file" multiple accept=".csv,.ofx,.qfx,.txt,.tsv,.pdf" hidden><input id="bk" type="file" accept=".json" hidden><script>${js}</script></body></html>`);
console.log((fs.statSync('dist/where-it-went.html').size/1e6).toFixed(2)+' MB');
