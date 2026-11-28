// app.js — Token Launch Radar. Baris data.js: "slug|name|cat|ch0|nCh|ltvl|p50|p15r|p85r|lps|pool|st|wl|age|intercept|slopeEffect"
// turunan: tvl=10^(ltvl/10000), p15=p50*p15r, p85=p50*p85r, pool=kolom pool eksak ($), mult=p50/tvl, capEff=net/cost.
// PERBAIKAN PRESISI 28 Nov 2026: pool disimpan eksak di data.js (bukan rate 2 desimal x p50);
// ltvl x10000. Borrow memakai logika substring usesBorrow() (lib/cost-table.ts), bukan exact-match.
(function(){var R=window.RADAR,M=R.meta;
var D=R.rows.split(";").map(function(line,i){var f=line.split("|");var r={i:i,slug:f[0],name:f[1],cat:+f[2],ch0:+f[3],nCh:+f[4],ltvl:+f[5],p50:+f[6]*1000,p15r:+f[7],p85r:+f[8],lps:+f[9],pool:+f[10],listed:+f[11]===1,watch:+f[12]===1,age:+f[13],a:+f[14],bEff:+f[15]};
r.tvl=Math.pow(10,r.ltvl/10000);r.p15=r.p50*r.p15r;r.p85=r.p50*r.p85r;r.mult=r.p50/r.tvl;return r;});
var S={tier:10000,sort:"raev",cat:"",chain:"",status:"all",minEv:0,q:"",watch:true,sel:-1};
var $=function(id){return document.getElementById(id);};
function fmt(n){if(n>=1e9)return "$"+(n/1e9).toFixed(2)+"B";if(n>=1e6)return "$"+(n/1e6).toFixed(1)+"M";if(n>=1e3)return "$"+(n/1e3).toFixed(1)+"k";return "$"+Math.round(n);}
function fmt2(n){return(n<0?"-$":"$")+Math.abs(n).toFixed(2);}
function cn(i){return R.chains[i];}
function costFor(tier,r){var c=R.costs[cn(r.ch0)]||M.fallback;var gas=c[0]+3*c[1]+(r.nCh>1?c[2]:0)+c[4]+c[3];var slip=tier*c[5]/10000;var cat=(R.cats[r.cat]||"").toLowerCase();var bor=(cat.indexOf("lending")>=0||cat.indexOf("cdp")>=0||cat.indexOf("leveraged")>=0||cat.indexOf("collateral")>=0||cat==="restaking"||cat==="liquid restaking")?tier*0.65*0.045*60/365:0;var lock=tier*0.03*60/365;return{gas:gas,slip:slip,bor:bor,lock:lock,total:gas+slip+bor+lock};}
function share(tier,tvl){return Math.min(0.05,Math.max(0.0001,tier/(tvl*0.02)));}
function netEv(tier,r){var c=costFor(tier,r),s=share(tier,r.tvl);return{net:r.pool*s-c.total,gross:r.pool*s,share:s,cost:c};}
function raev(tier,r){return netEv(tier,r).net/Math.max((r.p85-r.p15)/r.p50,0.05);}
function filtered(){var q=S.q.toLowerCase(),out=[];
for(var i=0;i<D.length;i++){var r=D[i];
if(S.watch&&!r.watch)continue;if(S.cat!==""&&R.cats[r.cat]!==S.cat)continue;if(S.chain!==""&&cn(r.ch0)!==S.chain)continue;
if(S.status==="pre"&&r.listed)continue;if(S.status==="listed"&&!r.listed)continue;
if(q&&r.slug.toLowerCase().indexOf(q)<0&&r.name.toLowerCase().indexOf(q)<0)continue;
if(netEv(S.tier,r).net<S.minEv)continue;out.push(r);}
var s=S.sort,t=S.tier;
out.sort(function(a,b){var d=0;
if(s==="raev")d=raev(t,b)-raev(t,a);else if(s==="fdv")d=b.p50-a.p50;else if(s==="netev")d=netEv(t,b).net-netEv(t,a).net;
else if(s==="tvl")d=b.tvl-a.tvl;else if(s==="lps")d=b.lps-a.lps;else d=b.age-a.age;
return d||a.slug.localeCompare(b.slug);});return out;}
function rangeBar(r){var lo=Math.log10(Math.max(1,r.p15)),mid=Math.log10(Math.max(1,r.p50)),hi=Math.log10(Math.max(1,r.p85));var span=Math.max(0.01,hi-lo),m=(mid-lo)/span*100;
return '<div class="bar"><i style="left:0%;width:100%"></i><b style="left:calc('+m+'% - 2px)"></b></div>';}
function pills(r){var h='<span class="pill">'+cn(r.ch0)+"</span>";if(r.nCh>1)h+=' <span class="pill l2">+'+(r.nCh-1)+"</span>";return h;}
function renderKpis(){var c=[[fmt(M.preTvl),"Total Unlaunched TVL"],[M.watch,"Watchlist tercakup"],[M.spearman.toFixed(3),"OOS Spearman"],[M.coverage.toFixed(2),"Conformal Coverage P15–P85"],[fmt(M.medianP50),"Median Implied FDV (pre-token)"]];
$("kpis").innerHTML=c.map(function(x){return '<div class="kpi"><b>'+x[0]+'</b><span>'+x[1]+"</span></div>";}).join("");}
function renderTable(){var list=filtered();$("count").textContent=list.length+" protokol ditampilkan dari 300 baris board.";
if(!list.length){$("rows").innerHTML="";$("detail").innerHTML="<p>Tidak ada hasil untuk filter ini.</p>";return;}
if(S.sel<0||list.indexOf(D[S.sel])<0)S.sel=list[0].i;
var h="";
for(var i=0;i<list.length;i++){var r=list[i],ev=netEv(S.tier,r),ce=ev.net/ev.cost.total;
h+='<tr data-i="'+r.i+'" class="'+(r.i===S.sel?"sel ":"")+(r.listed?"listed":"")+'">'
+"<td class='num'>"+(i+1)+"</td>"
+"<td><b>"+r.name+"</b><br><span class='slug'>"+r.slug+"</span>"+(r.listed?'<br><span class="badge badge-listed">TOKEN SUDAH TERCATAT</span>':"")+(r.watch?' <span class="badge">WATCHLIST</span>':"")+"</td>"
+"<td><span class='badge'>"+R.cats[r.cat]+"</span></td><td>"+pills(r)+"</td>"
+"<td class='num'>"+fmt(r.p50)+rangeBar(r)+"</td>"
+"<td class='num "+(ev.net>=0?"pos":"neg")+"'>"+fmt2(ev.net)+"</td>"
+"<td class='num'>"+ce.toFixed(2)+"x</td><td class='num'>"+r.lps+"</td></tr>";}
$("rows").innerHTML=h;renderDetail(D[S.sel]);}
function waterfall(r){var yhat=Math.log10(r.p50/r.tvl);
var cum=[r.a,r.a+r.bEff],lbl=["Intercept (a)","efek logTVL"];
var mn=Math.min.apply(null,cum.concat([r.a]))-0.2,mx=Math.max.apply(null,cum.concat([r.a]))+0.2;
var W=340,H=120,bw=52,gap=12;
function X(i){return 10+i*(bw+gap);}function Y(v){return 100-(v-mn)/(mx-mn)*80;}
var s='<svg viewBox="0 0 '+W+" "+H+'" width="100%">';
for(var i=0;i<2;i++){var v0=i===0?r.a:cum[i-1],v1=cum[i];var y0=Y(Math.max(v0,v1)),hh=Math.max(2,Math.abs(Y(v0)-Y(v1)));
if(i===0)s+='<rect x="'+X(i)+'" y="'+Y(r.a)+'" width="'+bw+'" height="'+Math.max(2,100-Y(r.a))+'" fill="#9A5B13"/>';
else s+='<rect x="'+X(i)+'" y="'+y0+'" width="'+bw+'" height="'+hh+'" fill="'+(v1>=v0?"#1F6F6B":"#A33B2E")+'"/>';
s+='<text x="'+(X(i)+bw/2)+'" y="'+(y0-4)+'" font-size="10" text-anchor="middle" fill="#1C2733">'+v1.toFixed(2)+"</text>";
s+='<text x="'+(X(i)+bw/2)+'" y="115" font-size="9" text-anchor="middle" fill="#5B6B7A">'+lbl[i]+"</text>";}
return s+"</svg><p class='note'>ŷ = "+M.a.toFixed(2)+" + ("+M.b.toFixed(2)+" × "+(r.ltvl/10000).toFixed(2)+") = "+yhat.toFixed(2)+" (log10 FDV/TVL) × TVL "+fmt(r.tvl)+" = "+fmt(r.p50)+" · P15 "+fmt(r.p15)+" – P85 "+fmt(r.p85)+".</p>";}
function renderDetail(r){if(!r)return;
var ev=netEv(S.tier,r),c=ev.cost,rank=r.i+1;
var stepsHtml;
if(R.topFarm&&R.topFarm[String(rank)]){stepsHtml="<ol class='steps'>"+R.topFarm[String(rank)].map(function(s){return "<li><b>"+s.slice(0,s.indexOf("]")+1)+"</b> "+s.slice(s.indexOf("]")+1)+"</li>";}).join("")+"</ol>";}
else{stepsHtml="<p class='note'>Farm lengkap (7 langkah + audit biaya &amp; EV) tersedia di board.json baris ini. Total biaya tier $10k: "+fmt2(costFor(10000,r).total)+".</p>";}
$("detail").innerHTML=
"<h2>"+r.name+"</h2><p><span class='badge'>"+R.cats[r.cat]+"</span> "+pills(r)
+(r.listed?' <span class="badge badge-listed">TOKEN SUDAH TERCATAT — pembanding, bukan target launch</span>':"")
+" · Launch Readiness "+r.lps+"/100</p>"
+"<div class='card'><h3>Dekomposisi valuasi (waterfall, log10)</h3>"+waterfall(r)+"</div>"
+"<div class='card'><h3>Cost vs Return — tier $"+S.tier.toLocaleString("en-US")+"</h3>"
+"<div class='kv'><span>Total cost 60 hari</span><b>"+fmt2(c.total)+"</b></div>"
+"<div class='kv'><span>Gas/fee "+fmt2(c.gas)+" · Slippage "+fmt2(c.slip)+"</span><span>Borrow "+fmt2(c.bor)+" · Lockup "+fmt2(c.lock)+"</span></div>"
+"<div class='kv'><span>Estimasi alokasi (pool × share)</span><b>"+fmt2(ev.gross)+"</b></div>"
+"<div class='kv'><span>Net Farm EV</span><b class='"+(ev.net>=0?"pos":"neg")+"'>"+fmt2(ev.net)+"</b></div>"
+"<div class='kv'><span>Risk/reward (P50 EV / cost)</span><b>"+(ev.net/c.total).toFixed(2)+"x</b></div></div>"
+"<div class='card'><h3>Alur farm ("+(R.topFarm&&R.topFarm[String(rank)]?R.topFarm[String(rank)].length:7)+" langkah, 60 hari)</h3>"+stepsHtml+"</div>"
+"<div class='card'><h3>Model linear (satu-satunya penjelas: logTVL)</h3><p>ŷ = "+M.a.toFixed(3)+" + ("+M.b.toFixed(3)+" × log10 TVL). Kategori, rantai, umur, dan momentum tidak dipakai model — hanya komponen Launch Readiness Score.</p></div>"
+"<p class='note'>Lihat di board.json: rank "+rank+" · slug "+r.slug+" · multiple P50 "+r.mult.toFixed(2)+"x.</p>";}
function renderModel(){var cards=[["Spearman OOF",M.spearman.toFixed(3)],["MdAPE OOF",M.mdape.toFixed(3)],["Coverage P15–P85",M.coverage.toFixed(2)],["OLS intercept / slope / s",M.a+" / "+M.b+" / "+M.s]];
$("modelCards").innerHTML=cards.map(function(x){return '<div class="kpi"><b>'+x[1]+'</b><span>'+x[0]+"</span></div>";}).join("");
var W=520,H=130,pad=34; // H 170→130 (verifikasi 28 Nov 2026): supaya tabel ablasi 4 baris muat penuh dalam viewport 1440x900
var xs=D.map(function(r){return Math.log10(r.tvl);}),ys=D.map(function(r){return Math.log10(r.p50);});
var x0=Math.min.apply(null,xs)-0.2,x1=Math.max.apply(null,xs)+0.2;
var y0=Math.min.apply(null,ys.concat(D.map(function(r){return Math.log10(r.p15);}))) -0.2;
var y1=Math.max.apply(null,ys.concat(D.map(function(r){return Math.log10(r.p85);}))) +0.2;
function X(v){return pad+(v-x0)/(x1-x0)*(W-pad*2);}function Y(v){return H-pad-(v-y0)/(y1-y0)*(H-pad*2);}
var s='<svg viewBox="0 0 '+W+" "+H+'">';
s+='<line x1="'+X(Math.max(x0,y0))+'" y1="'+Y(Math.max(x0,y0))+'" x2="'+X(Math.min(x1,y1))+'" y2="'+Y(Math.min(x1,y1))+'" stroke="#9A5B13" stroke-dasharray="4 3"/>';
for(var i=0;i<D.length;i++){var r=D[i];
s+='<line x1="'+X(xs[i])+'" y1="'+Y(Math.log10(r.p15))+'" x2="'+X(xs[i])+'" y2="'+Y(Math.log10(r.p85))+'" stroke="#1F6F6B" stroke-opacity="0.25"/>';
s+='<circle cx="'+X(xs[i])+'" cy="'+Y(ys[i])+'" r="3" fill="'+(r.listed?"#6B7280":"#1F6F6B")+'"/>';}
s+='<text x="10" y="16" font-size="11" fill="#5B6B7A">log10 Implied FDV</text><text x="'+(W-90)+'" y="'+(H-8)+'" font-size="11" fill="#5B6B7A">log10 TVL</text></svg>';
$("scatter").innerHTML=s;
var byCat={};D.forEach(function(r){(byCat[R.cats[r.cat]]=byCat[R.cats[r.cat]]||[]).push(r.mult);});
var med=Object.keys(byCat).map(function(k){var a=byCat[k].sort(function(x,y){return x-y;});return[k,a[Math.floor(a.length/2)],a.length];}).sort(function(a,b){return b[1]-a[1];}).slice(0,10);
var mx=Math.max.apply(null,med.map(function(m){return m[1];}));
$("mults").innerHTML=med.map(function(m){return "<div class='kv'><span>"+m[0]+" (n="+m[2]+")</span><b>"+m[1].toFixed(2)+"x</b></div><div class='bar'><i style='left:0;width:"+Math.round(m[1]/mx*100)+"%'></i></div>";}).join("");
$("ablBody").innerHTML="<tr><td>OLS (baseline Aragon)</td><td>— (R² 0,1229)</td><td>0,894</td><td>—</td></tr>"
+"<tr><td><b>Linear logTVL-only OLS (final)</b></td><td><b>"+M.spearman.toFixed(3)+"</b></td><td><b>"+M.mdape.toFixed(3)+"</b></td><td><b>"+M.coverage.toFixed(2)+"</b></td></tr>"
+"<tr><td>OLS fitur-lengkap (12 parameter)</td><td>"+M.abl[0].toFixed(3)+"</td><td>"+M.abl[1].toFixed(3)+"</td><td>"+M.abl[2].toFixed(2)+"</td></tr>"
+"<tr><td>Hierarchical shrinkage + k-NN residual (ronde 1)</td><td>"+M.abl[3].toFixed(3)+"</td><td>"+M.abl[4].toFixed(3)+"</td><td>"+M.abl[5].toFixed(2)+"</td></tr>"
+"<tr><td>Hierarchical shrinkage saja</td><td>"+M.abl[6].toFixed(3)+"</td><td>"+M.abl[7].toFixed(3)+"</td><td>"+M.abl[8].toFixed(2)+"</td></tr>";}
function bind(){$("fCat").innerHTML='<option value="">Semua kategori</option>'+R.cats.map(function(c){return "<option>"+c+"</option>";}).join("");
$("fChain").innerHTML='<option value="">Semua rantai</option>'+R.chains.map(function(c){return "<option>"+c+"</option>";}).join("");
$("q").addEventListener("input",function(e){S.q=e.target.value;S.sel=-1;renderTable();});
$("fCat").addEventListener("change",function(e){S.cat=e.target.value;S.sel=-1;renderTable();});
$("fChain").addEventListener("change",function(e){S.chain=e.target.value;S.sel=-1;renderTable();});
$("fStatus").addEventListener("change",function(e){S.status=e.target.value;S.sel=-1;renderTable();});
$("fEv").addEventListener("change",function(e){S.minEv=+e.target.value;S.sel=-1;renderTable();});
$("fSort").addEventListener("change",function(e){S.sort=e.target.value;renderTable();});
$("fWatch").addEventListener("change",function(e){S.watch=e.target.checked;S.sel=-1;renderTable();});
document.querySelectorAll(".tiers button").forEach(function(b){b.addEventListener("click",function(){
document.querySelectorAll(".tiers button").forEach(function(x){x.classList.remove("on");});b.classList.add("on");S.tier=+b.getAttribute("data-tier");renderTable();});});
$("rows").addEventListener("click",function(e){var tr=e.target.closest("tr");if(!tr)return;S.sel=+tr.getAttribute("data-i");renderTable();});
$("tabBoard").addEventListener("click",function(){$("tabBoard").classList.add("on");$("tabModel").classList.remove("on");$("viewBoard").hidden=false;$("viewModel").hidden=true;});
$("tabModel").addEventListener("click",function(){$("tabModel").classList.add("on");$("tabBoard").classList.remove("on");$("viewBoard").hidden=true;$("viewModel").hidden=false;renderModel();});}
renderKpis();bind();renderTable();
})();
