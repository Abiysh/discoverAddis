/* Country code and flag for the booking forms.
   Put data-phone on a phone <input> and this adds the flag and code boxes before it. */
window.DATPhone = (() => {
    // Country + dialling code. When countries share a code, the first group gets the flag.
    const countries = (
        "ET251 US1 RU7 IT39 GB44 NO47 AU61 MA212 RE262 SH290 FI358 GP590 CW599 " +
        "AD376 AE971 AF93 AG1 AI1 AL355 AM374 AO244 AR54 AS1 AT43 AW297 AX358 AZ994 " +
        "BA387 BB1 BD880 BE32 BF226 BG359 BH973 BI257 BJ229 BL590 BM1 BN673 BO591 BQ599 BR55 BS1 BT975 BW267 BY375 BZ501 " +
        "CA1 CC61 CD243 CF236 CG242 CH41 CI225 CK682 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CX61 CY357 CZ420 " +
        "DE49 DJ253 DK45 DM1 DO1 DZ213 EC593 EE372 EG20 EH212 ER291 ES34 FJ679 FK500 FM691 FO298 FR33 " +
        "GA241 GD1 GE995 GF594 GG44 GH233 GI350 GL299 GM220 GN224 GQ240 GR30 GT502 GU1 GW245 GY592 " +
        "HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IM44 IN91 IO246 IQ964 IR98 IS354 JE44 JM1 JO962 JP81 " +
        "KE254 KG996 KH855 KI686 KM269 KN1 KP850 KR82 KW965 KY1 KZ7 LA856 LB961 LC1 LI423 LK94 LR231 LS266 LT370 LU352 LV371 LY218 " +
        "MC377 MD373 ME382 MF590 MG261 MH692 MK389 ML223 MM95 MN976 MO853 MP1 MQ596 MR222 MS1 MT356 MU230 MV960 MW265 MX52 MY60 MZ258 " +
        "NA264 NC687 NE227 NF672 NG234 NI505 NL31 NP977 NR674 NU683 NZ64 OM968 " +
        "PA507 PE51 PF689 PG675 PH63 PK92 PL48 PM508 PR1 PS970 PT351 PW680 PY595 QA974 RO40 RS381 RW250 " +
        "SA966 SB677 SC248 SD249 SE46 SG65 SI386 SJ47 SK421 SL232 SM378 SN221 SO252 SR597 SS211 ST239 SV503 SX1 SY963 SZ268 " +
        "TC1 TD235 TG228 TH66 TJ992 TK690 TL670 TM993 TN216 TO676 TR90 TT1 TV688 TW886 TZ255 " +
        "UA380 UG256 UY598 UZ998 VA39 VC1 VE58 VG1 VI1 VN84 VU678 WF681 WS685 XK383 YE967 YT262 ZA27 ZM260 ZW263"
    ).split(" ").map(item => ({ iso: item.slice(0, 2), dial: item.slice(2) }));

    // In these countries the first 0 is part of the number
    const KEEP_ZERO = ["39", "225", "229", "242", "378"];
    const FLAGS = "https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.10.0/flags/4x3/";

    const names = window.Intl && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
    const nameOf = iso => (names && names.of(iso)) || iso;
    const emoji = iso => String.fromCodePoint(...[...iso].map(letter => 127397 + letter.charCodeAt(0)));
    const byIso = iso => countries.find(country => country.iso === iso);
    const element = (tag, properties) => Object.assign(document.createElement(tag), properties);

    // Ethiopia first, then A to Z
    const list = [...countries].sort((a, b) =>
        (b.iso === "ET") - (a.iso === "ET") || nameOf(a.iso).localeCompare(nameOf(b.iso)));

    function build(number) {
        const box = element("span", { className: "phone-box" });
        const picker = element("span", { className: "phone-flag" });
        const blank = element("span", { textContent: "🌐" });
        const flag = element("img", { alt: "", hidden: true });
        const select = element("select", {});
        select.setAttribute("aria-label", "Choose your country");
        select.append(new Option("Choose your country", ""),
            ...list.map(c => new Option(`${nameOf(c.iso)} +${c.dial} ${emoji(c.iso)}`, c.iso)));
        const code = element("input", {
            type: "tel", className: "phone-code", placeholder: "+251",
            maxLength: 6, required: number.required, autocomplete: "tel-country-code"
        });
        code.setAttribute("aria-label", "Country code");
        number.autocomplete = "tel-national";

        number.before(box);
        picker.append(blank, flag, select);
        box.append(picker, code, number);

        let chosen = "";
        function show(iso) {
            chosen = iso;
            select.value = iso;
            flag.hidden = !iso;
            blank.hidden = Boolean(iso);
            blank.textContent = "🌐";
            if (iso) {
                flag.src = FLAGS + iso.toLowerCase() + ".svg";
                flag.alt = nameOf(iso);
                picker.title = nameOf(iso);
            }
        }
        // If the flag picture cannot load, show the country letters
        flag.addEventListener("error", () => {
            flag.hidden = true;
            blank.hidden = false;
            blank.textContent = chosen;
        });

        // Choosing from the list
        select.addEventListener("change", () => {
            const country = byIso(select.value);
            code.value = country ? "+" + country.dial : "";
            show(country ? country.iso : "");
            if (country) number.focus();
        });

        // Typing the code
        code.addEventListener("input", () => {
            const digits = code.value.replace(/\D/g, "").replace(/^00/, "").slice(0, 4);
            code.value = digits || code.value.startsWith("+") ? "+" + digits : "";
            if (byIso(chosen)?.dial === digits) return show(chosen);
            show(countries.find(c => c.dial === digits)?.iso || "");
        });

        // A full number like +44 7000... in the number box is split into code and number
        function split() {
            const raw = number.value.trim();
            if (!/^(\+|00)/.test(raw)) return;
            const digits = raw.replace(/\D/g, "").replace(/^00/, "");
            const current = byIso(chosen);
            const match = current && digits.startsWith(current.dial)
                ? current : countries.find(c => digits.startsWith(c.dial));
            if (!match) return;
            code.value = "+" + match.dial;
            show(match.iso);
            number.value = digits.slice(match.dial.length);
        }
        number.addEventListener("change", split);

        function problem(field, message) {
            field.focus();
            alert(message);
            return null;
        }

        number.fullNumber = () => {
            split();
            const dial = code.value.replace(/\D/g, "");
            let digits = number.value.replace(/\D/g, "");
            if (!countries.some(c => c.dial === dial)) return problem(code, "Please choose your country code.");
            if (!KEEP_ZERO.includes(dial)) digits = digits.replace(/^0/, "");
            if (dial === "1" && digits.length === 11) digits = digits.replace(/^1/, "");
            if (digits.length < 5 || dial.length + digits.length > 15) return problem(number, "Please check your phone number.");
            return `+${dial} ${digits}`;
        };
    }

    document.head.append(element("style", { textContent: `
        .phone-box { display: flex; align-items: stretch; gap: 6px; width: 100%; }
        .phone-box [hidden] { display: none !important; }
        .phone-box .phone-flag { position: relative; flex: none; display: flex; align-items: center; justify-content: center; gap: 4px; min-width: 40px; }
        .phone-box .phone-flag::after { content: "▾"; font-size: 10px; opacity: .6; }
        .phone-box .phone-flag img { width: 24px; height: 18px; border-radius: 2px; box-shadow: 0 0 0 1px rgba(0,0,0,.15); }
        .phone-box.phone-box select { position: absolute; inset: 0; width: 100%; height: 100%; min-width: 0; margin: 0; padding: 0; opacity: 0; cursor: pointer; font-size: 16px; }
        .phone-box.phone-box .phone-code { flex: none; width: 5.5em; min-width: 0; }
        .phone-box.phone-box input[data-phone] { flex: 1; width: 100%; min-width: 0; }
        .booking-field .phone-box.phone-box input { padding-right: 4px; }
        .booking-field .phone-box.phone-box .phone-code { width: 3.4em; }
        .booking-card form .phone-flag, .form-group .phone-flag { padding: 0 8px; border: 1px solid #d9ddd9; border-radius: 3px; background: #fff; }
    ` }));

    document.querySelectorAll("input[data-phone]").forEach(build);

    // "+251 911223344", or null after telling the visitor what is wrong
    return { read: input => input.fullNumber ? input.fullNumber() : input.value.trim() };
})();
