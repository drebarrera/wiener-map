// The Vienna flag mark shown in the header and the welcome screen.
export default function WienLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" height="22px" width="33px" style={{flexShrink:0,marginRight:"6px"}} fill="none">
      <clipPath id="wien-a"><path d="M549 201H351s1 69 5 106c4 36 18 79 35 106 13 23 36 45 59 46 23 0 46-24 59-46 17-28 31-71 35-106 4-37 5-105 5-106"/></clipPath>
      <path fill="#fff" d="M0 0h900v600H0z"/>
      <path fill="#da121a" d="M0 0h900v300H0z"/>
      <g transform="translate(-69.247 -80.77)scale(1.15385)" clipPath="url(#wien-a)">
        <path style={{fill:"#da121a"}} d="M350 200h200v260H350z"/>
        <path style={{stroke:"#fff",strokeWidth:42}} d="M450 200v260M348 299h200"/>
        <path style={{stroke:"#000",strokeWidth:2}} d="M428 201v76h-78m0 44h78v139m44 0V321h78m0-44h-78v-77m-37 0v84h-85m0 30h85v160m30 0V314h85m0-30h-85v-85"/>
      </g>
      <path style={{stroke:"#000",strokeWidth:2}} d="M549 171H351s1.2 68.6 5 106c4.2 36 18.2 79 35 106 13.4 22.7 36 45 59 46 23 0 45.6-24.2 59-46 16.7-27.9 30.7-71 35-106 4.2-37.2 5.3-105 5-106z" transform="translate(-69.247 -46.154)scale(1.15385)"/>
    </svg>
  )
}
