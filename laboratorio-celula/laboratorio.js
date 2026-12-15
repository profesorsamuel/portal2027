
const names=["Inicio","1 · Video 1","2 · Video 2","3 · Video 3","4 · Hipótesis","5 · Conclusión"];
const nav=document.getElementById("nav");
names.forEach((n,i)=>{const b=document.createElement("button");b.textContent=n;b.addEventListener("click",()=>go(i));nav.appendChild(b)});
function go(i){document.querySelectorAll("section").forEach((s,k)=>s.classList.toggle("on",k===i));nav.querySelectorAll("button").forEach((b,k)=>b.classList.toggle("on",k===i));window.scrollTo(0,0)}
go(0);
const Q=[
["¿Quién observó células vivas por primera vez?",["Robert Hooke","Anton van Leeuwenhoek","Rudolf Virchow"],1,"Hooke solo vio paredes de células muertas del corcho."],
["Un organismo formado por una sola célula es…",["pluricelular","unicelular","un tejido"],1,"Ejemplos: bacterias, amebas y paramecios."],
["La variable independiente es la que…",["se mide","se cambia a propósito","se mantiene igual"],1,"La dependiente es la que se mide."],
["Según la teoría celular, toda célula proviene de…",["el aire","otra célula existente","la luz"],1,"Es la unidad reproductiva (Virchow, 1855)."]];
const qd=document.getElementById("quiz");
Q.forEach(([t,o,a,f])=>{const d=document.createElement("div");d.className="q";d.innerHTML="<b>"+t+"</b>";const fb=document.createElement("div");fb.className="fb";
o.forEach((x,i)=>{const b=document.createElement("button");b.textContent=x;b.addEventListener("click",()=>{d.querySelectorAll("button").forEach(z=>z.className="");b.className=i===a?"ok":"no";fb.textContent=i===a?"¡Correcto! "+f:"Inténtalo otra vez.";});d.appendChild(b)});d.appendChild(fb);qd.appendChild(d)});
const v=id=>(document.getElementById(id).value||"—").trim()||"—";
function rep(){document.getElementById("out").textContent=
`INFORME DE LABORATORIO · Ciencias Naturales 7° A
Estudiante: ${v("nombre")}

1. Video 1 (youtube.com/watch?v=MAOuHuQ8ilE)
Observé: ${v("o1")}
Datos: ${v("d1a")} (${v("m1a")}); ${v("d1b")} (${v("m1b")}); ${v("d1c")} (${v("m1c")})
Uni o pluricelular: ${v("u1")}
Pregunta: ${v("p1")}
Fuente confiable: ${v("f1")}

2. Video 2 (youtube.com/watch?v=uimBY4QJL2I)
Observé: ${v("o2")}
Datos: ${v("d2a")} (${v("m2a")}); ${v("d2b")} (${v("m2b")}); ${v("d2c")} (${v("m2c")})
Uni o pluricelular: ${v("u2")}
Pregunta: ${v("p2")}
Fuente confiable: ${v("f2")}

3. Video 3 (youtube.com/watch?v=PbDdYaCC2Bo)
Observé: ${v("o3")}
Datos: ${v("d3a")} (${v("m3a")}); ${v("d3b")} (${v("m3b")}); ${v("d3c")} (${v("m3c")})
Uni o pluricelular: ${v("u3")}
Pregunta: ${v("p3")}
Fuente confiable: ${v("f3")}

4. Hipótesis
Si ${v("h1")}, entonces ${v("h2")}, porque ${v("h3")}.
V. independiente: ${v("vi")} | V. dependiente: ${v("vd")} | Controladas: ${v("vc")}

5. Conclusión
${v("c1")}
¿Apoyan los datos la hipótesis?: ${v("c2")}`}
function copy(){rep();navigator.clipboard&&navigator.clipboard.writeText(document.getElementById("out").textContent)}

document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>({start:()=>go(1),report:rep,copy:copy,print:()=>window.print()})[b.dataset.action]()));
document.querySelectorAll(".vid img").forEach(img=>img.addEventListener("error",()=>{img.hidden=true}));
