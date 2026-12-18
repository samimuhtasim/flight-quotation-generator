export interface Airport {
  code: string;
  /** The name printed in quotations, for example "Dhaka" or "London Heathrow". */
  city: string;
  country: string;
  name: string;
}

/**
 * CODE|City as printed|Country|Airport name
 *
 * Cities with several airports carry the airport in the printed name so that a
 * quotation never hides which airport the passenger uses.
 */
const RAW = `
DAC|Dhaka|BD|Hazrat Shahjalal International
CGP|Chattogram|BD|Shah Amanat International
ZYL|Sylhet|BD|Osmani International
CXB|Cox's Bazar|BD|Cox's Bazar
JSR|Jashore|BD|Jashore
SPD|Saidpur|BD|Saidpur
RJH|Rajshahi|BD|Shah Makhdum
BZL|Barishal|BD|Barishal
CCU|Kolkata|IN|Netaji Subhas Chandra Bose International
DEL|Delhi|IN|Indira Gandhi International
BOM|Mumbai|IN|Chhatrapati Shivaji Maharaj International
MAA|Chennai|IN|Chennai International
BLR|Bengaluru|IN|Kempegowda International
HYD|Hyderabad|IN|Rajiv Gandhi International
COK|Kochi|IN|Cochin International
AMD|Ahmedabad|IN|Sardar Vallabhbhai Patel International
GOI|Goa Dabolim|IN|Dabolim
GOX|Goa Mopa|IN|Manohar International
PNQ|Pune|IN|Pune
JAI|Jaipur|IN|Jaipur International
LKO|Lucknow|IN|Chaudhary Charan Singh International
GAU|Guwahati|IN|Lokpriya Gopinath Bordoloi International
IXA|Agartala|IN|Maharaja Bir Bikram
IXB|Bagdogra|IN|Bagdogra
IMF|Imphal|IN|Imphal International
BBI|Bhubaneswar|IN|Biju Patnaik International
PAT|Patna|IN|Jay Prakash Narayan
VNS|Varanasi|IN|Lal Bahadur Shastri International
SXR|Srinagar|IN|Sheikh ul Alam International
IXL|Leh|IN|Kushok Bakula Rimpochee
ATQ|Amritsar|IN|Sri Guru Ram Dass Jee International
IXC|Chandigarh|IN|Chandigarh International
TRV|Thiruvananthapuram|IN|Trivandrum International
CCJ|Kozhikode|IN|Calicut International
CJB|Coimbatore|IN|Coimbatore International
IXM|Madurai|IN|Madurai
TRZ|Tiruchirappalli|IN|Tiruchirappalli International
VTZ|Visakhapatnam|IN|Visakhapatnam
NAG|Nagpur|IN|Dr Babasaheb Ambedkar International
IDR|Indore|IN|Devi Ahilya Bai Holkar
UDR|Udaipur|IN|Maharana Pratap
IXZ|Port Blair|IN|Veer Savarkar International
KTM|Kathmandu|NP|Tribhuvan International
PKR|Pokhara|NP|Pokhara International
BWA|Bhairahawa|NP|Gautam Buddha International
PBH|Paro|BT|Paro International
CMB|Colombo|LK|Bandaranaike International
HRI|Hambantota|LK|Mattala Rajapaksa International
MLE|Male|MV|Velana International
GAN|Gan Island|MV|Gan International
KHI|Karachi|PK|Jinnah International
LHE|Lahore|PK|Allama Iqbal International
ISB|Islamabad|PK|Islamabad International
PEW|Peshawar|PK|Bacha Khan International
MUX|Multan|PK|Multan International
SKT|Sialkot|PK|Sialkot International
KBL|Kabul|AF|Kabul International
RGN|Yangon|MM|Yangon International
MDL|Mandalay|MM|Mandalay International
BKK|Bangkok|TH|Suvarnabhumi
DMK|Bangkok Don Mueang|TH|Don Mueang International
HKT|Phuket|TH|Phuket International
CNX|Chiang Mai|TH|Chiang Mai International
KBV|Krabi|TH|Krabi International
USM|Koh Samui|TH|Samui International
HDY|Hat Yai|TH|Hat Yai International
UTP|Pattaya|TH|U Tapao Rayong Pattaya International
KUL|Kuala Lumpur|MY|Kuala Lumpur International
SZB|Kuala Lumpur Subang|MY|Sultan Abdul Aziz Shah
PEN|Penang|MY|Penang International
LGK|Langkawi|MY|Langkawi International
BKI|Kota Kinabalu|MY|Kota Kinabalu International
KCH|Kuching|MY|Kuching International
JHB|Johor Bahru|MY|Senai International
SIN|Singapore|SG|Changi
CGK|Jakarta|ID|Soekarno Hatta International
HLP|Jakarta Halim|ID|Halim Perdanakusuma
DPS|Denpasar Bali|ID|Ngurah Rai International
SUB|Surabaya|ID|Juanda International
KNO|Medan|ID|Kualanamu International
YIA|Yogyakarta|ID|Yogyakarta International
LOP|Lombok|ID|Lombok International
UPG|Makassar|ID|Sultan Hasanuddin International
MNL|Manila|PH|Ninoy Aquino International
CEB|Cebu|PH|Mactan Cebu International
CRK|Clark|PH|Clark International
DVO|Davao|PH|Francisco Bangoy International
KLO|Kalibo|PH|Kalibo International
MPH|Boracay Caticlan|PH|Godofredo P Ramos
SGN|Ho Chi Minh City|VN|Tan Son Nhat International
HAN|Hanoi|VN|Noi Bai International
DAD|Da Nang|VN|Da Nang International
CXR|Nha Trang|VN|Cam Ranh International
PQC|Phu Quoc|VN|Phu Quoc International
KTI|Phnom Penh|KH|Techo International
PNH|Phnom Penh Pochentong|KH|Phnom Penh International
SAI|Siem Reap|KH|Siem Reap Angkor International
VTE|Vientiane|LA|Wattay International
LPQ|Luang Prabang|LA|Luang Prabang International
BWN|Bandar Seri Begawan|BN|Brunei International
HKG|Hong Kong|HK|Hong Kong International
MFM|Macau|MO|Macau International
TPE|Taipei|TW|Taoyuan International
TSA|Taipei Songshan|TW|Songshan
KHH|Kaohsiung|TW|Kaohsiung International
PEK|Beijing|CN|Beijing Capital International
PKX|Beijing Daxing|CN|Beijing Daxing International
PVG|Shanghai|CN|Shanghai Pudong International
SHA|Shanghai Hongqiao|CN|Shanghai Hongqiao International
CAN|Guangzhou|CN|Guangzhou Baiyun International
SZX|Shenzhen|CN|Shenzhen Baoan International
KMG|Kunming|CN|Kunming Changshui International
CTU|Chengdu Shuangliu|CN|Chengdu Shuangliu International
TFU|Chengdu|CN|Chengdu Tianfu International
CKG|Chongqing|CN|Chongqing Jiangbei International
XIY|Xi'an|CN|Xi'an Xianyang International
HGH|Hangzhou|CN|Hangzhou Xiaoshan International
NKG|Nanjing|CN|Nanjing Lukou International
WUH|Wuhan|CN|Wuhan Tianhe International
CSX|Changsha|CN|Changsha Huanghua International
XMN|Xiamen|CN|Xiamen Gaoqi International
TAO|Qingdao|CN|Qingdao Jiaodong International
CGO|Zhengzhou|CN|Zhengzhou Xinzheng International
HAK|Haikou|CN|Haikou Meilan International
SYX|Sanya|CN|Sanya Phoenix International
NNG|Nanning|CN|Nanning Wuxu International
TSN|Tianjin|CN|Tianjin Binhai International
DLC|Dalian|CN|Dalian Zhoushuizi International
SHE|Shenyang|CN|Shenyang Taoxian International
HRB|Harbin|CN|Harbin Taiping International
URC|Urumqi|CN|Urumqi Tianshan International
NGB|Ningbo|CN|Ningbo Lishe International
YIW|Yiwu|CN|Yiwu
NRT|Tokyo Narita|JP|Narita International
HND|Tokyo Haneda|JP|Haneda
KIX|Osaka|JP|Kansai International
ITM|Osaka Itami|JP|Itami
NGO|Nagoya|JP|Chubu Centrair International
FUK|Fukuoka|JP|Fukuoka
CTS|Sapporo|JP|New Chitose
OKA|Okinawa|JP|Naha
HIJ|Hiroshima|JP|Hiroshima
SDJ|Sendai|JP|Sendai
ICN|Seoul Incheon|KR|Incheon International
GMP|Seoul Gimpo|KR|Gimpo International
PUS|Busan|KR|Gimhae International
CJU|Jeju|KR|Jeju International
ULN|Ulaanbaatar|MN|Chinggis Khaan International
DXB|Dubai|AE|Dubai International
DWC|Dubai World Central|AE|Al Maktoum International
AUH|Abu Dhabi|AE|Zayed International
SHJ|Sharjah|AE|Sharjah International
RKT|Ras Al Khaimah|AE|Ras Al Khaimah International
DOH|Doha|QA|Hamad International
BAH|Bahrain|BH|Bahrain International
KWI|Kuwait City|KW|Kuwait International
MCT|Muscat|OM|Muscat International
SLL|Salalah|OM|Salalah
JED|Jeddah|SA|King Abdulaziz International
RUH|Riyadh|SA|King Khalid International
DMM|Dammam|SA|King Fahd International
MED|Madinah|SA|Prince Mohammad bin Abdulaziz International
TIF|Taif|SA|Taif International
AHB|Abha|SA|Abha International
YNB|Yanbu|SA|Prince Abdulmohsin bin Abdulaziz
TUU|Tabuk|SA|Prince Sultan bin Abdulaziz
AMM|Amman|JO|Queen Alia International
AQJ|Aqaba|JO|King Hussein International
BEY|Beirut|LB|Rafic Hariri International
BGW|Baghdad|IQ|Baghdad International
BSR|Basra|IQ|Basra International
EBL|Erbil|IQ|Erbil International
NJF|Najaf|IQ|Al Najaf International
IKA|Tehran|IR|Imam Khomeini International
MHD|Mashhad|IR|Mashhad International
TLV|Tel Aviv|IL|Ben Gurion
IST|Istanbul|TR|Istanbul
SAW|Istanbul Sabiha Gokcen|TR|Sabiha Gokcen International
ESB|Ankara|TR|Esenboga International
AYT|Antalya|TR|Antalya
ADB|Izmir|TR|Adnan Menderes
TZX|Trabzon|TR|Trabzon
TBS|Tbilisi|GE|Tbilisi International
BUS|Batumi|GE|Batumi International
EVN|Yerevan|AM|Zvartnots International
GYD|Baku|AZ|Heydar Aliyev International
ALA|Almaty|KZ|Almaty International
NQZ|Astana|KZ|Nursultan Nazarbayev International
TAS|Tashkent|UZ|Tashkent International
SKD|Samarkand|UZ|Samarkand International
FRU|Bishkek|KG|Manas International
DYU|Dushanbe|TJ|Dushanbe International
ASB|Ashgabat|TM|Ashgabat International
LHR|London Heathrow|GB|Heathrow
LGW|London Gatwick|GB|Gatwick
STN|London Stansted|GB|Stansted
LTN|London Luton|GB|Luton
LCY|London City|GB|London City
MAN|Manchester|GB|Manchester
BHX|Birmingham|GB|Birmingham
EDI|Edinburgh|GB|Edinburgh
GLA|Glasgow|GB|Glasgow International
NCL|Newcastle|GB|Newcastle International
LPL|Liverpool|GB|John Lennon
BRS|Bristol|GB|Bristol
LBA|Leeds Bradford|GB|Leeds Bradford
EMA|East Midlands|GB|East Midlands
ABZ|Aberdeen|GB|Aberdeen International
BFS|Belfast|GB|Belfast International
CWL|Cardiff|GB|Cardiff
DUB|Dublin|IE|Dublin
SNN|Shannon|IE|Shannon
ORK|Cork|IE|Cork
CDG|Paris Charles de Gaulle|FR|Charles de Gaulle
ORY|Paris Orly|FR|Orly
NCE|Nice|FR|Nice Cote d'Azur
LYS|Lyon|FR|Saint Exupery
MRS|Marseille|FR|Marseille Provence
TLS|Toulouse|FR|Toulouse Blagnac
FRA|Frankfurt|DE|Frankfurt am Main
MUC|Munich|DE|Franz Josef Strauss
BER|Berlin|DE|Berlin Brandenburg
DUS|Dusseldorf|DE|Dusseldorf
HAM|Hamburg|DE|Hamburg
STR|Stuttgart|DE|Stuttgart
CGN|Cologne Bonn|DE|Cologne Bonn
HAJ|Hannover|DE|Hannover
NUE|Nuremberg|DE|Nuremberg
LEJ|Leipzig|DE|Leipzig Halle
AMS|Amsterdam|NL|Schiphol
EIN|Eindhoven|NL|Eindhoven
BRU|Brussels|BE|Brussels
CRL|Brussels Charleroi|BE|Brussels South Charleroi
LUX|Luxembourg|LU|Luxembourg
ZRH|Zurich|CH|Zurich
GVA|Geneva|CH|Geneva
BSL|Basel|CH|EuroAirport Basel Mulhouse Freiburg
VIE|Vienna|AT|Vienna International
SZG|Salzburg|AT|Salzburg
MAD|Madrid|ES|Adolfo Suarez Barajas
BCN|Barcelona|ES|Josep Tarradellas El Prat
AGP|Malaga|ES|Malaga Costa del Sol
VLC|Valencia|ES|Valencia
SVQ|Seville|ES|Seville
PMI|Palma de Mallorca|ES|Palma de Mallorca
ALC|Alicante|ES|Alicante Elche
BIO|Bilbao|ES|Bilbao
IBZ|Ibiza|ES|Ibiza
TFS|Tenerife South|ES|Tenerife South
LIS|Lisbon|PT|Humberto Delgado
OPO|Porto|PT|Francisco Sa Carneiro
FAO|Faro|PT|Faro
FNC|Madeira|PT|Cristiano Ronaldo International
FCO|Rome|IT|Leonardo da Vinci Fiumicino
CIA|Rome Ciampino|IT|Ciampino
MXP|Milan Malpensa|IT|Malpensa
LIN|Milan Linate|IT|Linate
BGY|Milan Bergamo|IT|Orio al Serio
VCE|Venice|IT|Marco Polo
NAP|Naples|IT|Naples International
BLQ|Bologna|IT|Guglielmo Marconi
FLR|Florence|IT|Peretola
PSA|Pisa|IT|Galileo Galilei
TRN|Turin|IT|Turin
VRN|Verona|IT|Villafranca
CTA|Catania|IT|Fontanarossa
PMO|Palermo|IT|Falcone Borsellino
BRI|Bari|IT|Karol Wojtyla
ATH|Athens|GR|Eleftherios Venizelos
SKG|Thessaloniki|GR|Makedonia
HER|Heraklion|GR|Nikos Kazantzakis
JTR|Santorini|GR|Santorini
JMK|Mykonos|GR|Mykonos
LCA|Larnaca|CY|Larnaca International
PFO|Paphos|CY|Paphos International
MLA|Malta|MT|Malta International
CPH|Copenhagen|DK|Kastrup
BLL|Billund|DK|Billund
AAL|Aalborg|DK|Aalborg
ARN|Stockholm|SE|Arlanda
GOT|Gothenburg|SE|Landvetter
MMX|Malmo|SE|Malmo
OSL|Oslo|NO|Gardermoen
BGO|Bergen|NO|Flesland
TRD|Trondheim|NO|Vaernes
SVG|Stavanger|NO|Sola
TOS|Tromso|NO|Tromso
HEL|Helsinki|FI|Helsinki Vantaa
KEF|Reykjavik|IS|Keflavik International
TLL|Tallinn|EE|Lennart Meri
RIX|Riga|LV|Riga International
VNO|Vilnius|LT|Vilnius
WAW|Warsaw|PL|Warsaw Chopin
KRK|Krakow|PL|John Paul II International
GDN|Gdansk|PL|Lech Walesa
WRO|Wroclaw|PL|Copernicus
KTW|Katowice|PL|Katowice
POZ|Poznan|PL|Lawica
PRG|Prague|CZ|Vaclav Havel
BTS|Bratislava|SK|M R Stefanik
BUD|Budapest|HU|Ferenc Liszt International
OTP|Bucharest|RO|Henri Coanda International
CLJ|Cluj Napoca|RO|Avram Iancu
SOF|Sofia|BG|Sofia
BEG|Belgrade|RS|Nikola Tesla
ZAG|Zagreb|HR|Franjo Tudman
SPU|Split|HR|Split
DBV|Dubrovnik|HR|Dubrovnik
LJU|Ljubljana|SI|Joze Pucnik
SJJ|Sarajevo|BA|Sarajevo International
SKP|Skopje|MK|Skopje International
TIA|Tirana|AL|Mother Teresa
PRN|Pristina|XK|Adem Jashari
TGD|Podgorica|ME|Podgorica
KIV|Chisinau|MD|Chisinau
KBP|Kyiv|UA|Boryspil International
MSQ|Minsk|BY|Minsk National
SVO|Moscow Sheremetyevo|RU|Sheremetyevo
DME|Moscow Domodedovo|RU|Domodedovo
VKO|Moscow Vnukovo|RU|Vnukovo
LED|Saint Petersburg|RU|Pulkovo
KZN|Kazan|RU|Kazan
JFK|New York JFK|US|John F Kennedy International
EWR|Newark|US|Newark Liberty International
LGA|New York LaGuardia|US|LaGuardia
BOS|Boston|US|Logan International
IAD|Washington Dulles|US|Dulles International
DCA|Washington Reagan|US|Ronald Reagan National
BWI|Baltimore|US|Baltimore Washington International
PHL|Philadelphia|US|Philadelphia International
BUF|Buffalo|US|Buffalo Niagara International
SYR|Syracuse|US|Syracuse Hancock International
ROC|Rochester|US|Greater Rochester International
ALB|Albany|US|Albany International
PIT|Pittsburgh|US|Pittsburgh International
ATL|Atlanta|US|Hartsfield Jackson International
CLT|Charlotte|US|Charlotte Douglas International
RDU|Raleigh Durham|US|Raleigh Durham International
MIA|Miami|US|Miami International
FLL|Fort Lauderdale|US|Fort Lauderdale Hollywood International
MCO|Orlando|US|Orlando International
TPA|Tampa|US|Tampa International
JAX|Jacksonville|US|Jacksonville International
MSY|New Orleans|US|Louis Armstrong International
BNA|Nashville|US|Nashville International
MEM|Memphis|US|Memphis International
ORD|Chicago O'Hare|US|O'Hare International
MDW|Chicago Midway|US|Midway International
DTW|Detroit|US|Detroit Metropolitan
CLE|Cleveland|US|Hopkins International
CMH|Columbus|US|John Glenn International
CVG|Cincinnati|US|Cincinnati Northern Kentucky International
IND|Indianapolis|US|Indianapolis International
MKE|Milwaukee|US|Milwaukee Mitchell International
MSP|Minneapolis|US|Minneapolis Saint Paul International
STL|Saint Louis|US|Lambert International
MCI|Kansas City|US|Kansas City International
OMA|Omaha|US|Eppley Airfield
OKC|Oklahoma City|US|Will Rogers International
TUL|Tulsa|US|Tulsa International
DFW|Dallas|US|Dallas Fort Worth International
DAL|Dallas Love Field|US|Love Field
IAH|Houston|US|George Bush Intercontinental
HOU|Houston Hobby|US|William P Hobby
AUS|Austin|US|Austin Bergstrom International
SAT|San Antonio|US|San Antonio International
DEN|Denver|US|Denver International
SLC|Salt Lake City|US|Salt Lake City International
PHX|Phoenix|US|Sky Harbor International
TUS|Tucson|US|Tucson International
ABQ|Albuquerque|US|Albuquerque International Sunport
LAS|Las Vegas|US|Harry Reid International
LAX|Los Angeles|US|Los Angeles International
SAN|San Diego|US|San Diego International
SNA|Orange County|US|John Wayne
ONT|Ontario California|US|Ontario International
SFO|San Francisco|US|San Francisco International
SJC|San Jose California|US|Norman Y Mineta San Jose International
OAK|Oakland|US|Oakland International
SMF|Sacramento|US|Sacramento International
PDX|Portland|US|Portland International
SEA|Seattle|US|Seattle Tacoma International
ANC|Anchorage|US|Ted Stevens International
HNL|Honolulu|US|Daniel K Inouye International
YYZ|Toronto|CA|Toronto Pearson International
YTZ|Toronto Billy Bishop|CA|Billy Bishop Toronto City
YUL|Montreal|CA|Montreal Trudeau International
YOW|Ottawa|CA|Macdonald Cartier International
YQB|Quebec City|CA|Jean Lesage International
YHZ|Halifax|CA|Stanfield International
YYT|St Johns|CA|St Johns International
YWG|Winnipeg|CA|Winnipeg International
YQR|Regina|CA|Regina International
YXE|Saskatoon|CA|John G Diefenbaker International
YYC|Calgary|CA|Calgary International
YEG|Edmonton|CA|Edmonton International
YVR|Vancouver|CA|Vancouver International
YYJ|Victoria|CA|Victoria International
YXU|London Ontario|CA|London International
MEX|Mexico City|MX|Benito Juarez International
CUN|Cancun|MX|Cancun International
GDL|Guadalajara|MX|Guadalajara International
HAV|Havana|CU|Jose Marti International
NAS|Nassau|BS|Lynden Pindling International
KIN|Kingston|JM|Norman Manley International
MBJ|Montego Bay|JM|Sangster International
PUJ|Punta Cana|DO|Punta Cana International
PTY|Panama City|PA|Tocumen International
SJO|San Jose Costa Rica|CR|Juan Santamaria International
BOG|Bogota|CO|El Dorado International
UIO|Quito|EC|Mariscal Sucre International
LIM|Lima|PE|Jorge Chavez International
SCL|Santiago|CL|Arturo Merino Benitez International
EZE|Buenos Aires|AR|Ministro Pistarini International
MVD|Montevideo|UY|Carrasco International
GRU|Sao Paulo|BR|Guarulhos International
GIG|Rio de Janeiro|BR|Galeao International
BSB|Brasilia|BR|Brasilia International
CCS|Caracas|VE|Simon Bolivar International
SYD|Sydney|AU|Kingsford Smith
MEL|Melbourne|AU|Melbourne Tullamarine
AVV|Melbourne Avalon|AU|Avalon
BNE|Brisbane|AU|Brisbane
PER|Perth|AU|Perth
ADL|Adelaide|AU|Adelaide
CBR|Canberra|AU|Canberra
OOL|Gold Coast|AU|Gold Coast
CNS|Cairns|AU|Cairns
DRW|Darwin|AU|Darwin International
HBA|Hobart|AU|Hobart International
TSV|Townsville|AU|Townsville
NTL|Newcastle Australia|AU|Newcastle Williamtown
AKL|Auckland|NZ|Auckland
WLG|Wellington|NZ|Wellington International
CHC|Christchurch|NZ|Christchurch International
ZQN|Queenstown|NZ|Queenstown
NAN|Nadi|FJ|Nadi International
POM|Port Moresby|PG|Jacksons International
CAI|Cairo|EG|Cairo International
HRG|Hurghada|EG|Hurghada International
SSH|Sharm El Sheikh|EG|Sharm El Sheikh International
HBE|Alexandria|EG|Borg El Arab
TUN|Tunis|TN|Tunis Carthage
ALG|Algiers|DZ|Houari Boumediene
CMN|Casablanca|MA|Mohammed V International
RAK|Marrakesh|MA|Menara
TIP|Tripoli|LY|Tripoli International
KRT|Khartoum|SD|Khartoum International
JUB|Juba|SS|Juba International
ADD|Addis Ababa|ET|Bole International
NBO|Nairobi|KE|Jomo Kenyatta International
MBA|Mombasa|KE|Moi International
EBB|Entebbe|UG|Entebbe International
KGL|Kigali|RW|Kigali International
BJM|Bujumbura|BI|Melchior Ndadaye International
DAR|Dar es Salaam|TZ|Julius Nyerere International
JRO|Kilimanjaro|TZ|Kilimanjaro International
ZNZ|Zanzibar|TZ|Abeid Amani Karume International
JIB|Djibouti|DJ|Djibouti Ambouli International
MGQ|Mogadishu|SO|Aden Adde International
HGA|Hargeisa|SO|Egal International
JNB|Johannesburg|ZA|O R Tambo International
CPT|Cape Town|ZA|Cape Town International
DUR|Durban|ZA|King Shaka International
HRE|Harare|ZW|Robert Gabriel Mugabe International
VFA|Victoria Falls|ZW|Victoria Falls International
LUN|Lusaka|ZM|Kenneth Kaunda International
LLW|Lilongwe|MW|Kamuzu International
MPM|Maputo|MZ|Maputo International
WDH|Windhoek|NA|Hosea Kutako International
GBE|Gaborone|BW|Sir Seretse Khama International
LAD|Luanda|AO|Quatro de Fevereiro
FIH|Kinshasa|CD|N'djili International
LOS|Lagos|NG|Murtala Muhammed International
ABV|Abuja|NG|Nnamdi Azikiwe International
KAN|Kano|NG|Mallam Aminu Kano International
PHC|Port Harcourt|NG|Port Harcourt International
ACC|Accra|GH|Kotoka International
ABJ|Abidjan|CI|Felix Houphouet Boigny International
DSS|Dakar|SN|Blaise Diagne International
BKO|Bamako|ML|Modibo Keita International
ROB|Monrovia|LR|Roberts International
FNA|Freetown|SL|Freetown International
BJL|Banjul|GM|Banjul International
DLA|Douala|CM|Douala International
NSI|Yaounde|CM|Yaounde Nsimalen International
LBV|Libreville|GA|Leon M'ba International
MRU|Mauritius|MU|Sir Seewoosagur Ramgoolam International
RUN|Reunion|RE|Roland Garros
SEZ|Seychelles|SC|Seychelles International
TNR|Antananarivo|MG|Ivato International
`;

export const AIRPORTS: Airport[] = RAW.trim()
  .split('\n')
  .map((line) => {
    const [code, city, country, name] = line.split('|');
    return { code, city, country, name };
  });

/** Other spellings that show up in screenshots, mapped to an airport code. */
export const CITY_ALIASES: Record<string, string> = {
  dacca: 'DAC',
  chittagong: 'CGP',
  jessore: 'JSR',
  barisal: 'BZL',
  'coxs bazar': 'CXB',
  calcutta: 'CCU',
  'new delhi': 'DEL',
  bombay: 'BOM',
  madras: 'MAA',
  bangalore: 'BLR',
  cochin: 'COK',
  trivandrum: 'TRV',
  calicut: 'CCJ',
  kualalumpur: 'KUL',
  'don mueang': 'DMK',
  suvarnabhumi: 'BKK',
  bali: 'DPS',
  denpasar: 'DPS',
  saigon: 'SGN',
  'ho chi minh': 'SGN',
  danang: 'DAD',
  heathrow: 'LHR',
  gatwick: 'LGW',
  stansted: 'STN',
  luton: 'LTN',
  narita: 'NRT',
  haneda: 'HND',
  incheon: 'ICN',
  gimpo: 'GMP',
  'charles de gaulle': 'CDG',
  orly: 'ORY',
  medina: 'MED',
  kuwait: 'KWI',
  hamad: 'DOH',
  kiev: 'KBP',
  'st petersburg': 'LED',
  schiphol: 'AMS',
  fiumicino: 'FCO',
  malpensa: 'MXP',
  linate: 'LIN',
  newark: 'EWR',
  laguardia: 'LGA',
  dulles: 'IAD',
  "o'hare": 'ORD',
  'changi': 'SIN',
  xian: 'XIY',
  duesseldorf: 'DUS',
  marrakech: 'RAK',
};
