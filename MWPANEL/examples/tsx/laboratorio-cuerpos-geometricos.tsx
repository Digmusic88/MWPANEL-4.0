import React, { useMemo, useState } from 'react';

const SHAPES = [
  { id: 'cube', name: 'Cubo', faces: '6 caras cuadradas', net: 'cube', note: 'Todas sus aristas miden lo mismo.' },
  { id: 'box', name: 'Prisma rectangular', faces: '6 caras rectangulares', net: 'box', note: 'Las caras opuestas son iguales y paralelas.' },
  { id: 'triPrism', name: 'Prisma triangular', faces: '5 caras', net: 'triPrism', note: 'Tiene dos bases triangulares iguales.' },
  { id: 'pyramid', name: 'Pirámide cuadrangular', faces: '5 caras', net: 'pyramid', note: 'Cuatro triángulos se encuentran en el vértice.' },
  { id: 'hexPyramid', name: 'Pirámide hexagonal', faces: '7 caras', net: 'hexPyramid', note: 'Su base es un hexágono y tiene seis caras laterales.' },
  { id: 'cylinder', name: 'Cilindro', faces: '2 bases y 1 superficie curva', net: 'cylinder', note: 'Al desplegarlo aparece un rectángulo y dos círculos.' },
  { id: 'cone', name: 'Cono circular', faces: '1 base y 1 superficie curva', net: 'cone', note: 'Su superficie lateral se despliega como un sector circular.' },
  { id: 'sphere', name: 'Esfera', faces: '1 superficie curva', net: 'sphere', note: 'No tiene un desarrollo plano exacto; se aproxima mediante husos.' },
];

const POLYHEDRA = {
  cube: {
    vertices: [[-65,-65,-65],[65,-65,-65],[65,65,-65],[-65,65,-65],[-65,-65,65],[65,-65,65],[65,65,65],[-65,65,65]],
    faces: [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]],
  },
  box: {
    vertices: [[-85,-52,-48],[85,-52,-48],[85,52,-48],[-85,52,-48],[-85,-52,48],[85,-52,48],[85,52,48],[-85,52,48]],
    faces: [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]],
  },
  triPrism: {
    vertices: [[-68,62,-60],[68,62,-60],[0,-68,-60],[-68,62,60],[68,62,60],[0,-68,60]],
    faces: [[0,2,1],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]],
  },
  pyramid: {
    vertices: [[-75,62,-75],[75,62,-75],[75,62,75],[-75,62,75],[0,-82,0]],
    faces: [[0,3,2,1],[0,1,4],[1,2,4],[2,3,4],[3,0,4]],
  },
  hexPyramid: {
    vertices: [[-72,58,0],[-36,58,62],[36,58,62],[72,58,0],[36,58,-62],[-36,58,-62],[0,-86,0]],
    faces: [[0,1,2,3,4,5],[0,6,1],[1,6,2],[2,6,3],[3,6,4],[4,6,5],[5,6,0]],
  },
};

const palette = ['#6f9e8a', '#8bb6a3', '#d8a45f', '#e4bc82', '#7394a7', '#9fb8c5'];

function rotate(point, pitch, yaw) {
  const [x, y, z] = point;
  const ay = yaw * Math.PI / 180;
  const ax = pitch * Math.PI / 180;
  const x1 = x * Math.cos(ay) - z * Math.sin(ay);
  const z1 = x * Math.sin(ay) + z * Math.cos(ay);
  const y1 = y * Math.cos(ax) - z1 * Math.sin(ax);
  const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
  const perspective = 330 / (430 + z2);
  return { x: 210 + x1 * perspective, y: 170 + y1 * perspective, z: z2 };
}

function Solid({ shape, pitch, yaw }) {
  const model = POLYHEDRA[shape];
  if (model) {
    const points = model.vertices.map((point) => rotate(point, pitch, yaw));
    const faces = model.faces.map((face, index) => ({
      index,
      points: face.map((vertex) => points[vertex]),
      depth: face.reduce((sum, vertex) => sum + points[vertex].z, 0) / face.length,
    })).sort((a, b) => a.depth - b.depth);
    return <svg viewBox="0 0 420 340" role="img" aria-label="Cuerpo geométrico en perspectiva">
      <defs><filter id="shadow"><feDropShadow dx="0" dy="8" stdDeviation="8" floodOpacity=".16" /></filter></defs>
      <g filter="url(#shadow)">{faces.map((face) => <polygon
        key={face.index}
        points={face.points.map((point) => `${point.x},${point.y}`).join(' ')}
        fill={palette[face.index % palette.length]}
        fillOpacity=".9"
        stroke="#36594d"
        strokeWidth="2"
        strokeLinejoin="round"
      />)}</g>
    </svg>;
  }

  const angle = yaw * .55;
  if (shape === 'sphere') return <svg viewBox="0 0 420 340" role="img" aria-label="Esfera en perspectiva">
    <defs><radialGradient id="ball" cx="35%" cy="28%"><stop offset="0" stopColor="#f8e2b8"/><stop offset=".55" stopColor="#8bb6a3"/><stop offset="1" stopColor="#456f61"/></radialGradient></defs>
    <circle cx="210" cy="170" r="105" fill="url(#ball)" stroke="#36594d" strokeWidth="2"/>
    {[.25,.5,.75].map((value) => <ellipse key={value} cx="210" cy="170" rx={105 * value} ry="105" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="1.5" transform={`rotate(${angle} 210 170)`}/>) }
    <ellipse cx="210" cy="170" rx="105" ry={Math.max(18, Math.abs(Math.cos(pitch * Math.PI / 180)) * 38)} fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="1.5"/>
  </svg>;

  const isCone = shape === 'cone';
  return <svg viewBox="0 0 420 340" role="img" aria-label={isCone ? 'Cono en perspectiva' : 'Cilindro en perspectiva'}>
    <defs><linearGradient id="curved" x1="0" x2="1"><stop offset="0" stopColor="#507a6c"/><stop offset=".48" stopColor="#b9d5c8"/><stop offset="1" stopColor="#6f9e8a"/></linearGradient></defs>
    {!isCone && <path d="M115 105 L115 235 A95 28 0 0 0 305 235 L305 105Z" fill="url(#curved)" stroke="#36594d" strokeWidth="2"/>}
    {isCone && <path d="M210 62 L115 238 A95 28 0 0 0 305 238Z" fill="url(#curved)" stroke="#36594d" strokeWidth="2"/>}
    {!isCone && <ellipse cx="210" cy="105" rx="95" ry="28" fill="#bdd8cc" stroke="#36594d" strokeWidth="2"/>}
    <ellipse cx="210" cy={isCone ? 238 : 235} rx="95" ry="28" fill="#789f8e" stroke="#36594d" strokeWidth="2"/>
    {isCone && <circle cx="210" cy="62" r="5" fill="#d59a51"/>}
  </svg>;
}

function Net({ shape }) {
  const square = (x, y, w = 58, h = 58, key = `${x}-${y}`) => <rect key={key} x={x} y={y} width={w} height={h} rx="2"/>;
  let parts = null;
  if (shape === 'cube') parts = <>{square(68,116)}{square(126,116)}{square(184,116)}{square(242,116)}{square(126,58)}{square(126,174)}</>;
  if (shape === 'box') parts = <>{square(44,112,82,58)}{square(126,112,58,58)}{square(184,112,82,58)}{square(266,112,58,58)}{square(126,54,58,58)}{square(126,170,58,58)}</>;
  if (shape === 'triPrism') parts = <><rect x="86" y="108" width="74" height="92"/><rect x="160" y="108" width="74" height="92"/><rect x="234" y="108" width="74" height="92"/><polygon points="86,108 123,54 160,108"/><polygon points="234,200 271,254 308,200"/></>;
  if (shape === 'pyramid') parts = <><rect x="156" y="112" width="108" height="108"/><polygon points="156,112 210,42 264,112"/><polygon points="264,112 334,166 264,220"/><polygon points="156,220 210,290 264,220"/><polygon points="156,112 86,166 156,220"/></>;
  if (shape === 'hexPyramid') parts = <><polygon points="210,100 261,130 261,190 210,220 159,190 159,130"/>{[[210,100,210,30,261,130],[261,130,335,108,261,190],[261,190,320,250,210,220],[210,220,210,305,159,190],[159,190,92,250,159,130],[159,130,88,85,210,100]].map((p,i)=><polygon key={i} points={`${p[0]},${p[1]} ${p[2]},${p[3]} ${p[4]},${p[5]}`}/>)}</>;
  if (shape === 'cylinder') parts = <><rect x="95" y="94" width="230" height="132" rx="2"/><circle cx="60" cy="160" r="35"/><circle cx="360" cy="160" r="35"/></>;
  if (shape === 'cone') parts = <><path d="M205 176 L76 270 A190 190 0 0 1 334 270 Z"/><circle cx="205" cy="72" r="48"/></>;
  if (shape === 'sphere') parts = <>{[0,1,2,3,4,5].map((item)=><ellipse key={item} cx={85 + item * 50} cy="170" rx="34" ry="128"/>)}</>;
  return <svg className="net" viewBox="0 0 420 340" role="img" aria-label="Desarrollo plano imprimible">
    <g fill="#e9f3ee" stroke="#31594b" strokeWidth="2" strokeDasharray="7 4" strokeLinejoin="round">{parts}</g>
    <text x="210" y="326" textAnchor="middle">Líneas discontinuas: doblar · Contorno: recortar</text>
  </svg>;
}

export default function GeometryLab() {
  const [shapeId, setShapeId] = useState('cube');
  const [mode, setMode] = useState('solid');
  const [rotation, setRotation] = useState({ pitch: -18, yaw: 28 });
  const [drag, setDrag] = useState(null);
  const shape = useMemo(() => SHAPES.find((item) => item.id === shapeId), [shapeId]);

  const move = (event) => {
    if (!drag || mode !== 'solid') return;
    setRotation({ pitch: Math.max(-75, Math.min(75, drag.pitch + event.clientY - drag.y)), yaw: drag.yaw + event.clientX - drag.x });
  };

  return <main className="lab">
    <header>
      <div><span className="eyebrow">Laboratorio de geometría</span><h1>Cuerpos en tus manos</h1><p>Gira cada cuerpo, investiga sus caras y despliega su plantilla para construirlo en papel.</p></div>
      <div className="mode" role="group" aria-label="Tipo de vista">
        <button className={mode === 'solid' ? 'active' : ''} onClick={() => setMode('solid')}>Vista espacial</button>
        <button className={mode === 'net' ? 'active' : ''} onClick={() => setMode('net')}>Desarrollo plano</button>
      </div>
    </header>
    <section className="layout">
      <nav aria-label="Cuerpos geométricos">
        {SHAPES.map((item) => <button key={item.id} className={shapeId === item.id ? 'selected' : ''} onClick={() => { setShapeId(item.id); setMode('solid'); }}><span>{item.name}</span><small>{item.faces}</small></button>)}
      </nav>
      <article>
        <div
          className={`stage ${mode}`}
          onPointerDown={(event) => setDrag({ x: event.clientX, y: event.clientY, pitch: rotation.pitch, yaw: rotation.yaw })}
          onPointerMove={move}
          onPointerUp={() => setDrag(null)}
          onPointerLeave={() => setDrag(null)}
        >
          {mode === 'solid' ? <Solid shape={shapeId} pitch={rotation.pitch} yaw={rotation.yaw}/> : <Net shape={shape.net}/>} 
          <div className="hint">{mode === 'solid' ? 'Arrastra para cambiar la perspectiva' : 'Plantilla orientativa preparada para imprimir'}</div>
        </div>
        <div className="facts"><div><span>Figura</span><strong>{shape.name}</strong></div><div><span>Elementos</span><strong>{shape.faces}</strong></div><p>{shape.note}</p></div>
        <button className="transform" onClick={() => setMode(mode === 'solid' ? 'net' : 'solid')}>
          {mode === 'solid' ? 'Desplegar como plantilla de papel' : 'Volver a construir el cuerpo'}
        </button>
      </article>
    </section>
    <style>{`
      .lab{min-height:100vh;padding:28px;background:linear-gradient(145deg,#f7faf8,#edf4f0);color:#244238}.lab header{display:flex;justify-content:space-between;gap:20px;align-items:flex-end;max-width:1100px;margin:auto auto 22px}.eyebrow{font-size:12px;font-weight:800;letter-spacing:.15em;text-transform:uppercase;color:#b97832}.lab h1{font-family:Georgia,serif;font-size:clamp(30px,5vw,48px);margin:4px 0 7px}.lab header p{max-width:650px;margin:0;color:#63756e;line-height:1.55}.mode{display:flex;padding:4px;background:#dde9e3;border-radius:14px;white-space:nowrap}.mode button{border:0;padding:10px 13px;border-radius:10px;background:transparent;color:#496158;font-weight:700;cursor:pointer}.mode .active{background:#fff;color:#285a48;box-shadow:0 3px 12px #31594b18}.layout{display:grid;grid-template-columns:235px minmax(0,1fr);gap:18px;max-width:1100px;margin:auto}.lab nav{display:flex;flex-direction:column;gap:8px}.lab nav button{display:flex;flex-direction:column;text-align:left;border:1px solid #d7e3dd;background:#ffffffa8;border-radius:13px;padding:11px 13px;color:#314b42;cursor:pointer}.lab nav button span{font-weight:800}.lab nav small{margin-top:3px;color:#7a8c85}.lab nav .selected{border-color:#5e907e;background:#e5f1eb;box-shadow:inset 4px 0 #5e907e}.lab article{border:1px solid #d7e3dd;background:#fff;border-radius:22px;padding:16px;box-shadow:0 18px 45px #29483b12}.stage{position:relative;min-height:400px;display:grid;place-items:center;overflow:hidden;border-radius:16px;background:radial-gradient(circle at 50% 42%,#fff,#edf4f0);touch-action:none;user-select:none;cursor:grab}.stage:active{cursor:grabbing}.stage svg{width:min(100%,560px);height:auto}.stage.net{background:#fffdf8;cursor:default}.net text{font:12px sans-serif;fill:#6b7772;stroke:none}.hint{position:absolute;left:50%;bottom:13px;transform:translateX(-50%);padding:7px 12px;border-radius:20px;background:#ffffffd9;color:#63756e;font-size:12px;box-shadow:0 5px 18px #24423812;white-space:nowrap}.facts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:13px}.facts div,.facts p{margin:0;padding:11px 13px;background:#f5f8f6;border-radius:12px}.facts span{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#809088}.facts strong{display:block;margin-top:4px}.facts p{grid-column:1/-1;color:#52675f;line-height:1.45}.transform{width:100%;margin-top:12px;border:0;border-radius:13px;padding:13px 16px;background:#315f50;color:#fff;font-weight:800;cursor:pointer;box-shadow:0 8px 20px #315f5033}.transform:hover{background:#244d40}@media(max-width:760px){.lab{padding:18px}.lab header{align-items:stretch;flex-direction:column}.layout{grid-template-columns:1fr}.lab nav{display:grid;grid-template-columns:repeat(2,1fr)}.stage{min-height:350px}.facts{grid-template-columns:1fr}.facts p{grid-column:auto}}@media print{.lab{padding:0;background:#fff}.lab header>div:first-child,.lab nav,.mode,.facts,.transform,.hint{display:none!important}.layout{display:block}.lab article{border:0;box-shadow:none}.stage{min-height:auto;background:#fff}.stage.solid:after{content:'Selecciona Desarrollo plano antes de imprimir';font-weight:bold}.stage.solid svg{display:none}}
    `}</style>
  </main>;
}
