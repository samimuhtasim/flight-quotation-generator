export interface Airline {
  code: string;
  name: string;
  /** Other spellings seen in screenshots, lower case. */
  aliases?: string[];
}

const RAW = `
BS|US Bangla Airlines|us-bangla airlines,us-bangla,us bangla,usbangla
BG|Biman Bangladesh Airlines|biman bangladesh,biman
VQ|Novoair|novo air
2A|Air Astra|airastra
MH|Malaysia Airlines|malaysia airline
AK|AirAsia|air asia
D7|AirAsia X|air asia x
FD|Thai AirAsia|thai air asia
OD|Batik Air Malaysia|batik air,malindo air
ID|Batik Air Indonesia|
TG|Thai Airways|thai airways international
SL|Thai Lion Air|
PG|Bangkok Airways|
DD|Nok Air|
VZ|Thai Vietjet Air|thai vietjet
SQ|Singapore Airlines|singapore airline
TR|Scoot|
EK|Emirates|emirates airlines,emirates airline
FZ|flydubai|fly dubai
EY|Etihad Airways|etihad
G9|Air Arabia|
3L|Air Arabia Abu Dhabi|
QR|Qatar Airways|qatar airway
SV|Saudia|saudi arabian airlines,saudi airlines,saudia airlines
XY|flynas|fly nas
F3|flyadeal|fly adeal
KU|Kuwait Airways|
J9|Jazeera Airways|jazeera
GF|Gulf Air|
WY|Oman Air|
OV|SalamAir|salam air
RJ|Royal Jordanian|
ME|Middle East Airlines|
TK|Turkish Airlines|turkish airline,turk hava yollari
PC|Pegasus Airlines|pegasus
AI|Air India|
IX|Air India Express|
6E|IndiGo|indigo airlines
SG|SpiceJet|spice jet
QP|Akasa Air|
UK|Vistara|
UL|SriLankan Airlines|srilankan,sri lankan airlines
Q2|Maldivian|
PK|Pakistan International Airlines|pia
PA|Airblue|
RA|Nepal Airlines|
H9|Himalaya Airlines|
KB|Druk Air|drukair
B3|Bhutan Airlines|
8M|Myanmar Airways International|
CX|Cathay Pacific|cathay pacific airways,cathay
UO|HK Express|hong kong express
HX|Hong Kong Airlines|
CI|China Airlines|
BR|EVA Air|eva airways
CZ|China Southern Airlines|china southern
MU|China Eastern Airlines|china eastern
CA|Air China|
HU|Hainan Airlines|
3U|Sichuan Airlines|
MF|Xiamen Air|xiamen airlines
ZH|Shenzhen Airlines|
FM|Shanghai Airlines|
8L|Lucky Air|
NX|Air Macau|
JL|Japan Airlines|
NH|All Nippon Airways|ana
MM|Peach Aviation|peach
KE|Korean Air|
OZ|Asiana Airlines|asiana
7C|Jeju Air|
TW|T'way Air|
LJ|Jin Air|
VN|Vietnam Airlines|
VJ|VietJet Air|vietjet
QH|Bamboo Airways|
GA|Garuda Indonesia|garuda
JT|Lion Air|
QZ|Indonesia AirAsia|indonesia air asia
PR|Philippine Airlines|
5J|Cebu Pacific|cebu pacific air
BI|Royal Brunei Airlines|royal brunei
K6|Cambodia Airways|air cambodia
QV|Lao Airlines|
BA|British Airways|
VS|Virgin Atlantic|
U2|easyJet|
FR|Ryanair|
W6|Wizz Air|
LS|Jet2|
EI|Aer Lingus|
AF|Air France|
KL|KLM Royal Dutch Airlines|klm
LH|Lufthansa|
EW|Eurowings|
DE|Condor|
LX|SWISS|swiss international air lines
OS|Austrian Airlines|austrian
SN|Brussels Airlines|
IB|Iberia|
VY|Vueling|
UX|Air Europa|
TP|TAP Air Portugal|tap portugal
AZ|ITA Airways|
A3|Aegean Airlines|aegean
SK|SAS Scandinavian Airlines|scandinavian airlines
DY|Norwegian|
AY|Finnair|
FI|Icelandair|
LO|LOT Polish Airlines|lot polish
OK|Czech Airlines|
RO|TAROM|
JU|Air Serbia|
BT|airBaltic|air baltic
SU|Aeroflot|
HY|Uzbekistan Airways|
KC|Air Astana|
J2|Azerbaijan Airlines|azal
MS|EgyptAir|egypt air
ET|Ethiopian Airlines|ethiopian
KQ|Kenya Airways|
WB|RwandAir|rwanda air
SA|South African Airways|
AT|Royal Air Maroc|
TU|Tunisair|
AH|Air Algerie|
MK|Air Mauritius|
HM|Air Seychelles|
AA|American Airlines|
UA|United Airlines|
DL|Delta Air Lines|delta airlines
B6|JetBlue|jetblue airways
WN|Southwest Airlines|
AS|Alaska Airlines|
NK|Spirit Airlines|
F9|Frontier Airlines|
HA|Hawaiian Airlines|
AC|Air Canada|
WS|WestJet|
PD|Porter Airlines|
TS|Air Transat|
AM|Aeromexico|
CM|Copa Airlines|
AV|Avianca|
LA|LATAM Airlines|latam
AR|Aerolineas Argentinas|
QF|Qantas|qantas airways
VA|Virgin Australia|
JQ|Jetstar|jetstar airways
NZ|Air New Zealand|
FJ|Fiji Airways|
PX|Air Niugini|
`;

export const AIRLINES: Airline[] = RAW.trim()
  .split('\n')
  .map((line) => {
    const [code, name, aliases] = line.split('|');
    return { code, name, aliases: aliases ? aliases.split(',') : [] };
  });
