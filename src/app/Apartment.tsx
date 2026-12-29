/** Einrichtung in lokalen Grundrisskoordinaten. Die Bedienelemente liegen darüber. */
export function Apartment({ dark }: { dark: boolean }) {
  return (
    <g transform="translate(500 68) scale(1.56923 1.5679)" pointerEvents="none">
        <defs>
          <pattern id="apt-oak" patternTransform="rotate(90)" width="93" height="32" patternUnits="userSpaceOnUse">
            <rect width="93" height="32" fill={dark ? "#514639" : "#e6d7bf"}/>
            <path d="M0 0H93V16H0ZM42 16V32" stroke="#ac8d6855" fill={dark ? "#64574122" : "#fff6de44"} strokeWidth=".8"/>
            <path d="M5 5h57m-36 4h62M9 24h24m21 3h31" stroke="#b2886126"/>
          </pattern>
          <pattern id="apt-deck" width="38" height="38" patternUnits="userSpaceOnUse">
            <rect width="38" height="38" fill={dark ? "#584838" : "#b99472"}/>
            <path d="M0 0H38V38H0Z" fill="none" stroke="#674d38" strokeWidth=".8"/>
            <path d="M0 5H38M0 10H38M0 15H38M0 20H38M0 25H38M0 30H38M0 35H38" stroke="#765338" strokeWidth=".65"/>
          </pattern>
          <pattern id="apt-tile" width="19" height="19" patternUnits="userSpaceOnUse">
            <rect width="19" height="19" fill="#484743" stroke="#888"/>
          </pattern>
          <filter id="apt-shade" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="2" dy="4" stdDeviation="3" floodOpacity=".19"/>
          </filter>
          <clipPath id="apt-inside">
            <path d="M188 76H607V225H669L715 486H0V298H188Z"/>
          </clipPath>
        </defs>
        <path d="M188 76H607V225H669L715 486H0V298H188Z" fill="url(#apt-oak)" filter="url(#apt-shade)"/>
        <path d="M188 0H607V76H188Z" fill="url(#apt-deck)" stroke={dark ? "#b9c9b9" : "#405345"} strokeOpacity=".6" strokeDasharray="6 5" strokeWidth="2"/>
        <g opacity={dark ? 0 : 1} clipPath="url(#apt-inside)" fill="#fff8d98c">
          <path d="M230 76h82L450 342H368ZM442 76h84L644 310H560ZM566 486h46L533 337h-46Z"/>
        </g>
        <g stroke={dark ? "#b9c9b9" : "#405345"} strokeOpacity=".32" strokeWidth="1" filter="url(#apt-shade)">
          <rect x="406" y="104" width="104" height="113" rx="1" fill={dark ? "#656554" : "#c7bca6"}/>
          <rect x="411" y="109" width="94" height="103" rx="3" fill="none"/>
          {/* Büro und Wohnbereich */}
          <rect x="194" y="82" width="37" height="120" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="199" y="99" width="6" height="46" rx="3" fill={dark ? "#b9c9b9" : "#405345"}/>
          <rect x="211" y="106" width="10" height="31" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="238" y="107" width="30" height="31" rx="9" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="387" y="95" width="52" height="130" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="431" y="182" width="39" height="43" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="391" y="99" width="42" height="38" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="391" y="138" width="42" height="40" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="391" y="179" width="42" height="41" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="558" y="122" width="24" height="90" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="562" y="133" width="4" height="68" rx="3" fill={dark ? "#b9c9b9" : "#405345"}/>
          <rect x="462" y="115" width="30" height="63" rx="15" fill={dark ? "#70604e" : "#c3a484"}/>
          {/* Schlafzimmer */}
          <rect x="6" y="359" width="73" height="112" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="11" y="364" width="29" height="21" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="44" y="364" width="29" height="21" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="7" y="390" width="71" height="79" rx="3" fill="#a6afa1"/>
          <rect x="7" y="392" width="71" height="13" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="231" y="359" width="24" height="121" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          {/* Bad mit erhöhtem Duschbereich */}
          <rect x="264" y="332" width="29" height="30" rx="3" fill="#c7c9c6"/>
          <rect x="265" y="353" width="27" height="6" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="346" y="334" width="30" height="39" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="349" y="337" width="24" height="31" rx="7" fill="#fffaf1"/>
          <circle cx="362" cy="353" r="2" fill={dark ? "#b9c9b9" : "#405345"}/>
          <rect x="346" y="384" width="29" height="20" rx="10" fill="#fffaf1"/>
          <rect x="367" y="384" width="8" height="20" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="261" y="414" width="115" height="69" rx="0" fill="url(#apt-tile)"/>
          <rect x="307" y="414" width="69" height="3" rx="3" fill="#8dc6c8"/>
          <rect x="315" y="472" width="45" height="2" rx="3" fill="#aaa"/>
          <rect x="264" y="451" width="27" height="29" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <circle cx="358" cy="448" r="10" fill="#aaa"/>
          <circle cx="358" cy="448" r="7" fill="#dedede"/>
          {/* Kochinsel und Servierwagen */}
          <rect x="382" y="340" width="143" height="45" rx="3" fill="#655943"/>
          {/* Kochinsel und Servierwagen */}
          <rect x="382" y="340" width="143" height="11" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="397" y="355" width="34" height="24" rx="3" fill="#aaa"/>
          <rect x="400" y="358" width="28" height="18" rx="3" fill="#dcd7ca"/>
          <rect x="456" y="354" width="38" height="27" rx="3" fill="#252828"/>
          <circle cx="466" cy="361" r="5" fill="#666"/>
          <circle cx="466" cy="374" r="5" fill="#666"/>
          <circle cx="483" cy="361" r="5" fill="#666"/>
          <circle cx="483" cy="374" r="5" fill="#666"/>
          <rect x="527" y="340" width="43" height="45" rx="2" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="530" y="343" width="37" height="39" rx="2" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="533" y="346" width="21" height="24" rx="3" fill="#46423f"/>
          <rect x="535" y="359" width="17" height="9" rx="3" fill="#b3b0a9"/>
          <circle cx="543" cy="363" r="4" fill="#fffaf3"/>
          <circle cx="561" cy="351" r="5" fill="#625448"/>
          <circle cx="561" cy="366" r="5" fill="#625448"/>
          {/* Küchenzeile */}
          <rect x="418" y="448" width="34" height="34" rx="3" fill="#a5a9a4"/>
          <rect x="454" y="450" width="125" height="32" rx="3" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="537" y="453" width="36" height="22" rx="3" fill="#48433c"/>
          <rect x="460" y="455" width="19" height="17" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <g transform="translate(642 401) rotate(-10)">
            <rect x="-47" y="-35" width="23" height="22" rx="6" fill={dark ? "#606961" : "#f0e9dc"}/>
            <rect x="-47" y="13" width="23" height="22" rx="6" fill={dark ? "#606961" : "#f0e9dc"}/>
            <rect x="26" y="-57" width="25" height="114" rx="6" fill="#b49e83"/>
            <rect x="27" y="-55" width="19" height="54" rx="5" fill="#e5d4ba"/>
            <rect x="27" y="1" width="19" height="54" rx="5" fill="#e5d4ba"/>
            <rect x="46" y="-56" width="6" height="112" rx="3" fill="#c6af90"/>
            <rect x="-25" y="-51" width="50" height="102" rx="7" fill={dark ? "#70604e" : "#c3a484"}/>
            <circle cx="0" cy="0" r="9" fill={dark ? "#606961" : "#f0e9dc"}/>
          </g>
          <rect x="394" y="102" width="22" height="26" rx="3" fill="#bab49d"/>
          <rect x="394" y="177" width="23" height="26" rx="3" fill="#a8b19a"/>
          <circle cx="488" cy="38" r="19" fill={dark ? "#70604e" : "#c3a484"}/>
          <rect x="450" y="29" width="16" height="19" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
          <rect x="510" y="29" width="16" height="19" rx="3" fill={dark ? "#606961" : "#f0e9dc"}/>
        </g>
        <g fill="none" stroke={dark ? "#b9c9b9" : "#405345"} strokeWidth="3">
          <path d="M0 306V298H188V76H607V225H669L715 486H0V346M0 353H174M221 353H258V326H302M345 326H379V486M258 353V486"/>
          <path strokeWidth="11" d="M547 229H670M377 237H389"/>
          <path strokeWidth="2" opacity=".36" strokeDasharray="3 6" d="M383 78V237H188"/>
          <path strokeWidth="1.2" opacity=".55" d="M174 353v47a47 47 0 0 0 47-47M345 326v43a43 43 0 0 1-43-43M0 306h40a40 40 0 0 1-40 40"/>
        </g>
        <rect x="566" y="236" width="36" height="36" rx="6" fill="#302e29"/>
        <rect x="570" y="240" width="28" height="27" rx="4" fill="#151616"/>
        <path d="M584 265C570 263 578 253 580 251Q580 256 583 255Q587 248 584 243C597 254 594 265 584 265Z" fill="#ffb452"/>
        <text x="608" y="259" fontSize="13" fontWeight="800" fill={dark ? "#f4f2e7" : "#1d302a"}>Kamin</text>
    </g>
  );
}
