var u=Object.defineProperty;var s=Object.getOwnPropertySymbols;var x=Object.prototype.hasOwnProperty,g=Object.prototype.propertyIsEnumerable;var l=(a,t,o)=>t in a?u(a,t,{enumerable:!0,configurable:!0,writable:!0,value:o}):a[t]=o,d=(a,t)=>{for(var o in t||(t={}))x.call(t,o)&&l(a,o,t[o]);if(s)for(var o of s(t))g.call(t,o)&&l(a,o,t[o]);return a};import{i as r,j as c}from"./index-auqQ7Ar8.js";import{a as w}from"./router-DuM-69zt.js";import{ab as B,bt as I}from"./antd-C3NzBe0J.js";const T=({user:a,size:t=16,color:o="#ff69b4",onlyToday:m=!0,className:p="",style:f={},onHover:h})=>{if(!(m?r.isBirthdayToday(a):!!a.dateOfBirth))return null;const i=r.processBirthdayInfo(a),y=r.generateBirthdayTooltip(i.fullName),b=d({fontSize:t,color:o,marginLeft:"6px",cursor:"pointer",transition:"all 0.3s ease",animation:"birthday-glow 2s ease-in-out infinite alternate",filter:"drop-shadow(0 0 2px rgba(255, 105, 180, 0.6))"},f);return w.useEffect(()=>{const n="birthday-icon-animation";if(!document.getElementById(n)){const e=document.createElement("style");e.id=n,e.textContent=`
        @keyframes birthday-glow {
          0% {
            transform: scale(1);
            filter: drop-shadow(0 0 2px rgba(255, 105, 180, 0.6));
          }
          50% {
            transform: scale(1.1);
            filter: drop-shadow(0 0 4px rgba(255, 105, 180, 0.8));
          }
          100% {
            transform: scale(1);
            filter: drop-shadow(0 0 2px rgba(255, 105, 180, 0.6));
          }
        }
        
        .birthday-icon:hover {
          transform: scale(1.2) !important;
          filter: drop-shadow(0 0 6px rgba(255, 105, 180, 1)) !important;
        }
      `,document.head.appendChild(e)}},[]),c.jsx(B,{title:y,placement:"top",overlayClassName:"birthday-tooltip",children:c.jsx(I,{className:`birthday-icon ${p}`,style:b,onMouseEnter:h,"aria-label":`Cumpleaños de ${i.fullName}`,role:"img"})})};export{T as B};
