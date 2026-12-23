import { useId } from 'react';

function Garden({ night, grass }) {
  return <>
    <path fill={night ? '#414e78' : '#80b6b4'} d="M0 120 47 75 92 117 154 89 192 109 240 61V155H0Z"/>
    <path fill={night ? '#6374a2' : '#c4e1d7'} d="m26 95 21-20 22 21-16-7-6 5-4-8zM213 88l27-27v18l-10-1z"/>
    <path fill={night ? '#283959' : '#548f81'} d="M0 89Q68 152 240 108V154H0Z"/>
    <path fill={night ? '#536397' : '#87d3d3'} d="M0 138h240v54H0z"/>
    <path stroke="#fff" strokeWidth="2" opacity=".47" d="M18 144h34m7 4h13m113-6h38m-29 6h12"/>
    <path fill={grass} d="M0 145Q85 180 240 150V240H0Z"/>
    <path fill={night ? '#6b6786' : '#efd898'} d="M181 157Q75 172 85 197T46 240H188Q92 189 181 157"/>
    {[false,true].map(right => <g key={String(right)} transform={right ? 'translate(240 19) scale(-.8 .86)' : undefined}>
      <path fill={night ? '#392e4e' : '#855347'} d="M0 168Q18 129 4 55L16 53 18 93 49 57 46 71 20 109Q17 147 31 168Z"/>
      <path fill={night ? '#504372' : '#d77983'} d="M0 16Q29-5 52 22C90 15 97 65 61 66Q47 89 18 77L0 88Z"/>
      <path fill={night ? '#806499' : '#ffb8ae'} d="M0 0H56Q84 15 70 40Q52 65 26 52Q17 68 0 65Z"/>
      <path stroke={night ? '#b598c8' : '#fff1ce'} strokeWidth="4" strokeLinecap="round" d="M11 46l3 1m5-9 2-2m15-1h3m13-10 2-3m-8 67 2 1m-11 25-2 2"/>
      <path fill={night ? '#254458' : '#488c68'} d="M0 130q16-14 22 14 19-16 33 16H0ZM0 205q22 4 22 20 22-20 47 15H0Z"/>
      {[12,32,51].map((x,i)=><g key={x} transform={`translate(${x} ${[219,226,232][i]})`}>
        <path fill="#ffe5ca" d="M0 0C-10 1-8-7-3-4Q-1-13 2-5Q10-6 5 0Q8 7 0 4Q-7 7-5 1Z"/>
        <circle r="2.6" fill="#eb9b54"/>
      </g>)}
    </g>)}
  </>;
}

function Study({ night, floor }) {
  const timber = night ? '#44324d' : '#995a43';
  return <>
    <path fill={night ? '#464d7b' : '#89b5b6'} d="M0 148 68 96 100 131 180 88 240 110V175H0Z"/>
    {[30,52,78,152,178,201].map((x,i)=><path key={x} fill={night ? '#2c395a' : '#568b83'} transform={`translate(${x} ${98+i%3*12})`} d="M0 0-14 31H-9L-21 52H-14L-24 69H24L14 52H21L9 31H14Z"/>)}
    <path fill={timber} fillRule="evenodd" d="M0 0H240V187H0ZM33 157H207V70C207-10 33-10 33 70Z"/>
    <path fill="none" stroke={night ? '#b68b80' : '#f3b671'} strokeWidth="4" d="M33 157H207V70C207-10 33-10 33 70ZM120 11V158M33 76H207M0 162H240"/>
    <path fill={floor} d="M0 182H240V240H0Z"/>
    <path stroke={timber} opacity=".55" strokeWidth="2" d="M0 200H240M0 225H240M60 182 22 240M180 182 218 240"/>
    <path fill="#ffdc95" opacity=".22" d="M41 183H197L136 240H0Z"/>
    <ellipse cx="120" cy="213" rx="87" ry="24" fill={night ? '#75435e' : '#bb5854'} stroke="#e6b584" strokeWidth="3"/>
    {[false,true].map(right=><g key={String(right)} transform={right?'translate(240 0) scale(-1 1)':undefined}>
      <path fill={night?'#253456':'#236b6c'} d="M0 0H69Q59 60 24 91Q41 126 37 155H0Z"/>
      <path stroke="#fff" opacity=".21" strokeWidth="6" fill="none" d="M38 0Q35 46 13 90L19 153"/>
      <path stroke="#edb46e" strokeWidth="7" d="M0 85 29 94"/>
      <path stroke="#f1d291" strokeWidth="2" d="M29 94V110"/>
      <path fill="#edb46e" d="M29 106 24 120H34Z"/>
    </g>)}
  </>;
}

function Terrace({ night, floor }) {
  return <>
    <g transform="translate(47 51) rotate(-28)">
      <circle r="22" fill="#e58c82"/>
      <path fill="#ffcf99" d="M-21-6Q0 0 21-6L22 1Q0 7-22 1ZM-16 15Q0 19 16 15Q0 29-16 15"/>
      <path d="M-21-4C-61-1-41 10 0 9S62-4 21-4" fill="none" stroke="#ffe2ae" strokeWidth="4"/>
    </g>
    <path fill="#fff" opacity=".35" d="M0 116Q24 86 49 116Q68 101 93 135L142 128Q161 97 188 109Q214 68 240 98V188H0Z"/>
    <path fill={night ? '#64629a' : '#f9e3ec'} d="M0 142Q30 115 56 142Q89 129 109 159L167 144Q189 115 210 130Q223 113 240 120V189H0Z"/>
    <path fill={floor} d="M0 182Q120 148 240 182V240H0Z"/>
    <g fill="none" stroke="#edbd87" strokeWidth="2.5">
      <path d="M0 148Q120 112 240 148M12 145V180M50 136V171M191 136V171M228 145V180"/>
      <ellipse cx="120" cy="214" rx="105" ry="20"/>
      <ellipse cx="120" cy="214" rx="95" ry="15" strokeWidth="1"/>
    </g>
    <g stroke="#473859" strokeWidth="4" strokeLinecap="round">
      <path fill="none" d="M14 173 35 120 54 169M35 120V174"/>
      <g transform="translate(34 118) rotate(-28)">
        <path fill="#edac61" d="M-21-6H6V6H-21Z"/>
        <path fill="#776292" d="M-4-9H30V9H-4Z"/>
        <path stroke="#ffd58f" strokeWidth="6" d="M24-8V8"/>
      </g>
    </g>
  </>;
}

export default function HabitatLandscape({ scene, light }) {
  const id = useId().replace(/\W/g, '');
  const night = light === 'night';
  const terrace = scene === 'observatory';
  const sky = night ? ['#151b43','#605b9b','#e29c97'] : terrace ? ['#635eb6','#d8a6ce','#ffdaab'] : ['#58b9de','#bfebea','#ffe2ac'];
  const ground = night ? ['#435075','#252640'] : terrace ? ['#9183bd','#494979'] : scene === 'study' ? ['#e29861','#8c4940'] : ['#abd677','#4e966d'];
  const floor = `url(#land${id})`;
  return <>
    <defs>
      <linearGradient id={'sky'+id} x2="0" y2="1">
        <stop stopColor={sky[0]}/><stop offset=".47" stopColor={sky[1]}/><stop offset=".77" stopColor={sky[2]}/>
      </linearGradient>
      <linearGradient id={'land'+id} x2="0" y2="1">
        <stop stopColor={ground[0]}/><stop offset="1" stopColor={ground[1]}/>
      </linearGradient>
      <radialGradient id={'glow'+id}>
        <stop stopColor="#ffeca4" stopOpacity=".7"/><stop offset="1" stopColor="#ffe497" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="240" fill={`url(#sky${id})`}/>
    <g transform={scene === 'garden' ? 'translate(-21 -12)' : undefined}>
    <circle cx="170" cy="49" r="54" fill={`url(#glow${id})`}/>
    {night ? <path fill="#fff2c6" d="M170 32a17 17 0 1 0 17 20A15 15 0 0 1 170 32"/> : <circle cx="170" cy="49" r="15" fill="#fff3bf"/>}
    </g>
    {(night || terrace) && <g fill="#fff5d7">
      <path d="M89 22l2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM211 61l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>
      {[18,59,72,103,132,146,185,195,222,115,38,163].map((x,i)=><circle key={x} cx={x} cy={14+i*37%84} r={i%2+1}/>)}
    </g>}
    {!night && <path fill="#fff" opacity=".65" d="M54 57q4-8 14-7 9-20 25-4 10-1 15 11ZM143 82q4-9 13-7 13-16 26 0 12-2 17 7Z"/>}
    {scene === 'garden' ? <Garden night={night} grass={floor}/> : terrace ? <Terrace night={night} floor={floor}/> : <Study night={night} floor={floor}/>}
  </>;
}
