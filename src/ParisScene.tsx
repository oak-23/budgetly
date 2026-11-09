export default function ParisScene({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`paris-scene ${className}`}
      viewBox="0 0 520 290"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="363" cy="89" r="57" fill="#e7cda4" opacity=".65" />
      <path
        d="M20 212C101 174 135 207 199 198C277 188 311 166 379 182C444 199 468 175 520 179V290H0V225Z"
        fill="#c5d1bf"
      />
      <path
        d="M0 252C115 215 180 257 277 224C369 193 435 220 520 201V290H0Z"
        fill="#9bae9b"
        opacity=".5"
      />
      <g
        stroke="#5d7361"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M323 33V47M319 48H327L331 93L340 135L364 222H341L324 175L307 222H284L308 135L317 93L321 48M305 136H343M299 153H349M291 193H357M316 94H332M314 105H334"
          fill="#eef0df"
        />
        <path d="M306 136L334 106M314 106L342 136M300 152L336 120M312 120L348 152M291 191L341 153M307 153L357 191M284 222L324 193L364 222M324 176V191M309 218C309 194 339 194 339 218" />
        <path d="M281 224H368" strokeWidth="4" />
      </g>
      <g stroke="#81907b" strokeWidth="1.5" fill="#e4e5d5">
        <path d="M18 230V162L42 146L66 162V225M70 227V178L89 163L109 178V224M115 222V152L142 134L170 152V221M173 222V175L201 161L229 175V222" />
        <path d="M12 163H72M110 153H174M171 176H231M22 183H61M22 207H61M121 176H164M121 198H164M181 196H221" />
      </g>
      <g fill="#82937d">
        <path d="M30 171H36V181H30zM47 171H53V181H47zM30 190H36V200H30zM47 190H53V200H47zM130 161H136V172H130zM149 161H155V172H149zM130 181H136V193H130zM149 181H155V193H149zM130 204H136V217H130zM149 204H155V217H149zM83 185H90V195H83zM98 185H104V195H98zM188 182H194V192H188zM209 182H215V192H209zM188 203H194V215H188zM209 203H215V215H209z" />
      </g>
      <path
        d="M0 260C72 227 151 250 229 238C347 219 413 265 520 231"
        stroke="#e9e9d7"
        strokeWidth="18"
      />
      <path
        d="M0 274C108 242 148 268 241 252C346 234 445 281 520 253"
        stroke="#b9cbc4"
        strokeWidth="14"
      />
      <g fill="#6e866d">
        <ellipse cx="252" cy="196" rx="13" ry="23" />
        <ellipse cx="271" cy="202" rx="11" ry="19" />
        <ellipse cx="404" cy="191" rx="19" ry="29" />
        <ellipse cx="428" cy="198" rx="15" ry="24" />
        <ellipse cx="464" cy="184" rx="21" ry="37" />
        <ellipse cx="494" cy="194" rx="18" ry="31" />
      </g>
      <g stroke="#62765f" strokeWidth="2">
        <path d="M252 199V226M271 205V226M405 193V231M428 201V234M464 184V236M494 197V234" />
      </g>
      <g stroke="#8d9b8c" strokeWidth="1.5" strokeLinecap="round">
        <path d="M205 60Q212 54 219 60Q226 54 233 60M413 42Q420 36 427 42Q434 36 441 42M112 88Q117 84 122 88Q127 84 132 88" />
      </g>
      <path
        d="M56 249H107M81 237V253M55 237H108"
        stroke="#61765f"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
