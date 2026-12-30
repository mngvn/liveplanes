/**
 * Airlines by their ICAO callsign prefix: the three letters a flight
 * transmits ("DAL1554"), the two on the ticket ("DL1554"), and the name.
 *
 * Regional airlines fly under a mainline brand, and passengers know the
 * brand, so theirs is given too. Not every airline in the world: the ones
 * likely to be overhead. Any other three-letter callsign is still shown as
 * transmitted, and its route lookup names the airline.
 */
export interface Airline {
  icao: string;
  iata: string;
  name: string;
  /** "Delta Connection", when it flies as someone else. */
  brand?: string;
  kind: 'airline' | 'cargo' | 'private';
}

const PASSENGER = `
DAL DL Delta|EDV 9E Endeavor Air=Delta Connection|SKW OO SkyWest|RPA YX Republic Airways|GJS G7 GoJet=United Express
ENY MQ Envoy=American Eagle|ASH YV Mesa Airlines=United Express|JIA OH PSA Airlines=American Eagle|PDT PT Piedmont=American Eagle
QXE QX Horizon Air=Alaska|SCX SY Sun Country|UAL UA United|AAL AA American|SWA WN Southwest|ASA AS Alaska|HAL HA Hawaiian
FFT F9 Frontier|NKS NK Spirit|JBU B6 JetBlue|AAY G4 Allegiant|MXY MX Breeze|VXP XP Avelo|KAP 9K Cape Air|SIL 3M Silver Airways|BTQ 4B Boutique Air
ACA AC Air Canada|JZA QK Jazz=Air Canada Express|ROU RV Air Canada Rouge|WJA WS WestJet|WEN WR WestJet Encore|POE PD Porter|TSC TS Air Transat|FLE F8 Flair
AMX AM Aeroméxico|SLI 5D Aeroméxico Connect|VOI Y4 Volaris|VIV VB Viva|CMP CM Copa|AVA AV Avianca|LAN LA LATAM|TAM JJ LATAM Brasil|GLO G3 Gol|AZU AD Azul|ARG AR Aerolíneas Argentinas|LPE LP LATAM Perú
BAW BA British Airways|SHT BA British Airways|CFE CJ BA CityFlyer|VIR VS Virgin Atlantic|EZY U2 easyJet|EJU EC easyJet Europe|EZS DS easyJet Switzerland|EXS LS Jet2|TOM BY TUI Airways|LOG LM Loganair
RYR FR Ryanair|RUK RK Ryanair UK|EIN EI Aer Lingus|AFR AF Air France|TVF TO Transavia France|TRA HV Transavia|KLM KL KLM|KLC WA KLM Cityhopper=KLM
DLH LH Lufthansa|CLH CL Lufthansa CityLine=Lufthansa|EWG EW Eurowings|CFG DE Condor|SWR LX Swiss|EDW WK Edelweiss|AUA OS Austrian|BEL SN Brussels Airlines|LGL LG Luxair
IBE IB Iberia|IBS I2 Iberia Express|ANE YW Air Nostrum=Iberia Regional|VLG VY Vueling|AEA UX Air Europa|TAP TP TAP Air Portugal|ITY AZ ITA Airways|AEE A3 Aegean|WZZ W6 Wizz Air|WMT W4 Wizz Air Malta|WUK W9 Wizz Air UK
SAS SK SAS|NOZ DY Norwegian|NSZ D8 Norwegian|WIF WF Widerøe|FIN AY Finnair|ICE FI Icelandair|BTI BT airBaltic|LOT LO LOT Polish|CTN OU Croatia Airlines|ROT RO TAROM|ASL JU Air Serbia
THY TK Turkish Airlines|PGT PC Pegasus|SXS XQ SunExpress|AFL SU Aeroflot|ELY LY El Al|MSR MS EgyptAir|RAM AT Royal Air Maroc|DAH AH Air Algérie|TAR TU Tunisair
UAE EK Emirates|ETD EY Etihad|QTR QR Qatar Airways|FDB FZ flydubai|ABY G9 Air Arabia|SVA SV Saudia|KNE XY flynas|GFA GF Gulf Air|KAC KU Kuwait Airways|OMA WY Oman Air|RJA RJ Royal Jordanian|MEA ME Middle East Airlines
AIC AI Air India|AXB IX Air India Express|IGO 6E IndiGo|SEJ SG SpiceJet|AKJ QP Akasa Air|PIA PK Pakistan International|ALK UL SriLankan|BBC BG Biman Bangladesh
SIA SQ Singapore Airlines|TGW TR Scoot|MAS MH Malaysia Airlines|AXM AK AirAsia|XAX D7 AirAsia X|THA TG Thai Airways|AIQ FD Thai AirAsia|BKP PG Bangkok Airways|GIA GA Garuda Indonesia|LNI JT Lion Air|PAL PR Philippine Airlines|CEB 5J Cebu Pacific|HVN VN Vietnam Airlines|VJC VJ VietJet
CPA CX Cathay Pacific|HKE UO HK Express|CCA CA Air China|CES MU China Eastern|CSN CZ China Southern|CHH HU Hainan Airlines|CXA MF XiamenAir|CSC 3U Sichuan Airlines|CAL CI China Airlines|EVA BR EVA Air|SJX JX Starlux
JAL JL Japan Airlines|ANA NH All Nippon Airways|JJP GK Jetstar Japan|APJ MM Peach|SKY BC Skymark|TZP ZG Zipair|KAL KE Korean Air|AAR OZ Asiana|JJA 7C Jeju Air|JNA LJ Jin Air|TWB TW T'way Air
QFA QF Qantas|QLK QF QantasLink|JST JQ Jetstar|VOZ VA Virgin Australia|RXA ZL Rex|ANZ NZ Air New Zealand|FJI FJ Fiji Airways
ETH ET Ethiopian|KQA KQ Kenya Airways|SAA SA South African Airways|SFR FA FlySafair|RWD WB RwandAir|DTA DT TAAG Angola`;

const CARGO = `
FDX FX FedEx|UPS 5X UPS|GTI 5Y Atlas Air|PAC PO Polar Air Cargo|CKS K4 Kalitta Air|ABX GB ABX Air|ATN 8C Air Transport International|CLX CV Cargolux|BOX 3S AeroLogic
DHK D0 DHL Air|BCS QY European Air Transport|DAE L3 DHL Aero Expreso|MPH MP Martinair|ICL C8 Challenge Airlines|NCA KZ Nippon Cargo|CAO CA Air China Cargo|CKK CK China Cargo|SQC SQ Singapore Airlines Cargo
AJT M6 Amerijet|WGN KD Western Global|NCR N8 National Airlines|CJT W8 Cargojet|MTN C2 Mountain Air Cargo|CSJ BF Castle Aviation|IRO . CSA Air|BMJ . Bemidji Airlines|PCM . West Air|AMF A8 Ameriflight|SWN PT West Atlantic`;

const PRIVATE = `
EJA 1I NetJets|NJE NJ NetJets Europe|LXJ LXJ Flexjet|VJT . VistaJet|XOJ . XO|JRE . flyExclusive|TWY . Solairus|WUP . Wheels Up|JTL . Jet Linx|CNS . PlaneSense|LJY . LJ Aviation|PJC . Private Jet`;

function read(table: string, kind: Airline['kind']): Airline[] {
  return table
    .trim()
    .split(/[|\n]/)
    .map((entry) => {
      const [, icao, iata, rest] = /^(\S+) (\S+) (.+)$/.exec(entry.trim())!;
      const [name, brand] = rest.split('=');
      return { icao, iata, name, brand, kind };
    });
}

export const AIRLINES: Airline[] = [...read(PASSENGER, 'airline'), ...read(CARGO, 'cargo'), ...read(PRIVATE, 'private')];

const BY_ICAO = new Map(AIRLINES.map((a) => [a.icao, a]));

/** The airline a callsign's first three letters name, if this app knows it. */
export function airlineOf(callsign: string | undefined): Airline | undefined {
  const prefix = callsign && /^([A-Z]{3})\d/.exec(callsign)?.[1];
  return prefix ? BY_ICAO.get(prefix) : undefined;
}

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export interface Lookup {
  kind: 'callsign' | 'reg' | 'hex';
  value: string;
}

/**
 * What to look an aircraft up by, from whatever someone typed, likeliest
 * first: "DAL1554", "DL1554", "delta 1554", "N137EV", "G-XLEB", "a095aa".
 * Empty when it does not look like the name of any one aircraft.
 */
export function readQuery(query: string): Lookup[] {
  const typed = query.trim().toUpperCase();
  const q = plain(typed);
  if (q.length < 3 || q.length > 40) return [];
  const found: Lookup[] = [];
  const add = (kind: Lookup['kind'], value: string) => {
    if (value.length <= 10 && !found.some((f) => f.kind === kind && f.value === value)) found.push({ kind, value });
  };

  // An airline and a number, by either code or by name.
  const flight = /^(.*?[A-Z].*?)(\d{1,4}[A-Z]{0,2})$/.exec(q);
  const known = flight && BY_ICAO.get(flight[1]);
  if (flight && known) add('callsign', q);
  // A US tail number: N, then up to five characters, starting with a digit.
  if (/^N[1-9]\d{0,4}[A-Z]{0,2}$/.test(q) && q.length <= 6) add('reg', q);
  // A hyphen is how every other country writes a tail number.
  if (/^[A-Z0-9]{1,2}-[A-Z0-9]{2,5}$/.test(typed)) add('reg', typed);
  // Two characters and a number is the code on a ticket.
  const ticket = /^([A-Z]\d|\d[A-Z]|[A-Z]{2})(\d{1,4})$/.exec(q);
  if (ticket) {
    for (const airline of AIRLINES) if (airline.iata === ticket[1]) add('callsign', `${airline.icao}${ticket[2].replace(/^0+(?=\d)/, '')}`);
  }
  if (flight && flight[1].length > 3) {
    for (const airline of AIRLINES) if (plain(airline.name) === flight[1]) add('callsign', `${airline.icao}${flight[2]}`);
  }
  if (/^[0-9A-F]{6}$/.test(q) && !known) add('hex', q.toLowerCase());
  if (/^[A-Z]{3}\d[0-9A-Z]{0,4}$/.test(q)) add('callsign', q);
  // Military and charter callsigns: a word and a number, or just a word.
  if (found.length === 0 && /^[A-Z0-9]{3,8}$/.test(q) && /^[A-Z]{3,}\d+$/.test(q)) add('callsign', q);
  return found.slice(0, 3);
}
