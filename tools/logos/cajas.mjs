// genera cajas.json: [nombre, x0, y0, x1, y1, modo, sitio] en la foto (F1 a 1500 px de ancho, F2 a 1000x250); dy = desplazamiento de la lámina de referencia
import fs from 'fs';
const S = `mercedes|mercedes|1003
microsoft 560,1040,686,1072 fuerte|solera 520,1078,610,1098|teamviewer 566,1117,728,1144|petronas 500,1190,778,1232|amg 966,1181,1080,1200 mono! lado|signify 865,1228,975,1262|iwc 1335,1228,1395,1252 mono fp|microsoft2 1380,1256,1478,1280 color fp|snapdragon 5,1064,160,1100 mono rp|crowdstrike 24,1120,138,1138 mono rp
ferrari|ferrari|0
hp 520,45,610,122 color|zcg 628,44,672,66|ibm 640,104,685,126|zyn 698,107,745,128|unicredit 297,145,413,176 color|ceva 540,192,662,234|shell 705,160,782,230 color|puma 795,160,825,186|richardmille 972,145,1072,163|omr 992,175,1047,200|ambipar 880,238,992,270|unicredit2 1345,256,1458,290 color fp|vpower 22,56,148,88 color rp|peroni 36,100,130,140 mono rp
redbull|redbullracing|334
redbull 416,460,602,508 fuerte|rokt 652,448,737,474|oracle 452,515,762,578|carlyle 970,474,1070,494|hardrock 930,502,970,526|1password 974,506,1058,526|mobil 1332,555,1414,588 fuerte fp|mobil1 12,393,150,434 fuerte rp|heineken 50,443,130,482 mono rp
mclaren|mclaren|669
allwyn 555,706,660,736|gemini 362,759,576,808 color!|cisco 674,773,756,818|dell 290,806,355,830|mastercard 485,864,543,904 color|okx 565,842,680,890|velo 716,826,827,851 mono! lado|richardmille 934,804,1050,826|dpworld 924,825,1057,853 fuerte|speedmark 900,890,958,920 color|workday 1332,903,1412,942 mono fp|dropbox 15,742,150,776 mono rp
racingbulls|racingbulls|0
redbull 422,105,557,146 color|cashapp 652,114,745,140 color|visa 472,172,706,256 mono! lado|hugo 980,142,1060,166|mobil 958,172,1032,201 fuerte|octave 866,215,944,238|yugo 944,202,988,245 fuerte|cashapp2 1358,246,1466,276 mono fp|vcarb 50,50,118,140 mono rp|hugo2 60,143,115,160 mono rp
alpine|alpine|0
bwt 500,185,703,261 color|eni 480,45,632,102|avature 628,118,708,142|modo 715,97,778,142|msc 704,168,829,206 mono! lado|moser 965,148,1118,174|delphi 515,258,675,278|eni2 25,50,143,98 mono rp|indramind 48,122,122,152 mono rp
haas|haasf1team|334
gr 295,378,545,445 color|haas 460,474,800,606 mono! lado|ruckus 583,370,680,390|orion180 920,486,1015,514 color|fix 817,474,870,520|castore 362,532,432,550
audi|audi|668
bp 293,745,360,780 color|audi 513,730,603,764 fuerte|visitqatar 628,710,697,744|castrol 665,782,750,804|revolut 635,835,800,875|nexo 925,820,1040,850|ninjaone 882,886,992,918|visitqatar2 1318,898,1432,954 mono fp
williams|williams|669
wilkinson 298,745,362,780|atlassian 342,740,552,834|kraken 600,793,680,813|claude 682,789,774,816 fuerte!|duracell 556,718,656,740|brillio 958,804,1018,828|stephens 952,835,1054,866 fuerte|barclays 620,846,812,886|komatsu 420,878,592,915|keeper 864,902,988,936 fuerte|betway 1328,912,1440,958 mono fp|komatsu2 12,722,162,752 mono rp
astonmartin|astonmartin|334
aramco 562,498,738,552|maaden 475,390,595,430|coreweave 585,370,682,392|honda 345,486,460,518|valvoline 470,488,584,513 color|proforce 443,538,550,566|boss 765,497,827,520|pepperstone 942,473,1020,494|alas 940,496,1022,522|coinbase 15,393,155,428 mono rp
cadillac|cadillac|1003
crest 490,1076,605,1114|corescientific 598,1127,760,1156|twg 510,1182,738,1252|claro 1006,1188,1074,1218 fuerte|jimbeam 912,1222,995,1288|twggm 850,1256,906,1276|ifs 33,1058,137,1105 mono rp
f2-aix|aixracing|0
advance 555,168,680,205|metro 708,168,775,194|afs 532,90,580,106|jms 584,88,634,108|adif 363,128,412,143|virtex 80,170,130,185 mono fp|pirelli 76,193,128,212 raw fp|total 930,88,985,104 mono rp
f2-art|artgrandprix|0
aas 533,142,668,213 color|richardmille 634,99,762,126|singha 586,86,630,118|planb 522,92,564,110 mono! lado|cti 350,120,402,148|afteryou 350,152,402,168|yacco 575,38,612,55|pirelli 77,175,136,193 raw fp
f2-campos|camposracing|250
heraldo 626,305,716,336|griffincore 525,342,622,362|alessandros 548,380,686,458 color|fipresta 342,372,408,412|blinker 372,460,425,476|pirelli 80,415,137,433 raw fp|heraldo2 60,434,136,458 mono fp
f2-dams|damslucasoil|250
volito 648,356,720,378|erho 536,396,642,450 mono! lado|dps 342,378,410,398|t633 340,405,408,422|lucasoil 535,456,715,468|pirelli 84,440,134,454 mono fp
f2-hitech|hitech|500
claro 570,540,620,560|twg 494,616,684,702|gainbridge 306,615,388,632|corescientific 530,596,582,608|pirelli 76,686,132,704 raw fp|ifs 932,576,984,596 mono rp
f2-invicta|invictaracing|500
invicta 634,564,768,605 mono! lado|ijti 530,592,558,610|aspetar 568,596,622,612|netlogic 634,606,698,626|inpasa 706,614,762,640|ueno 515,640,635,694|kotinos 645,648,698,688|infinycore 730,666,792,680|pechugon 340,636,396,668 color|royal 375,708,424,726|avl 552,702,730,722|paraguay 68,668,142,692 color fp|pirelli 54,699,111,715 raw fp|ueno2 934,584,994,596 mono rp
f2-mp|mpmotorsport|750
panoro 532,842,640,864|prop 636,859,757,884 mono! lado|rofgo 500,910,648,938|adac 340,892,406,918|itq 104,906,138,930 mono fp|pirelli 62,934,118,950 raw fp
f2-prema|premaracing|750
quimicolor 518,838,600,862 color|saga 650,850,710,880|claro 736,868,784,888|pony 710,912,764,951 fuerte|diez 364,886,392,914|ravenol 380,962,433,976 raw|halo 562,952,706,970|crc 60,942,108,960 mono fp|pirelli 88,920,144,936 raw fp
f2-rodin|rodinmotorsport|1000
ptc 578,1038,606,1052|allroad 318,1118,394,1140|pirelli 78,1173,132,1190 mono fp
f2-trident|trident|1000
ecomvest 630,1050,712,1080|zeus 638,1097,718,1119 mono! lado|rockinroma 512,1090,582,1108|safin 335,1128,400,1154|waterford 515,1155,702,1188|pakelo 718,1170,754,1184|sparco 608,1196,668,1210|tognela 361,1202,398,1224|sts 88,1160,126,1184 color fp|pirelli 85,1186,128,1200 mono fp
f2-var|vanamersfoortracing|1250
hexacore 624,1302,692,1322|acct 526,1344,582,1358|corporativo 553,1409,702,1464 fuerte|pap 354,1365,392,1412|hrx 734,1416,808,1436 color|pirelli 78,1435,134,1454 mono fp|claro 938,1326,974,1342 mono rp`.split('\n');
const o = {};
for (let i = 0; i < S.length; i += 2) {
  const [id, foto, dy] = S[i].split('|'), f2 = id.startsWith('f2-');
  o[id] = { foto, dy: +dy, ruedas: f2 ? [248, 888, +dy + 166, 0] : [1220, 200, +dy + 224, 0], batalla: f2 ? 3.135 : 3.6, zf: f2 ? 1.26 : 1.8, alto: f2 ? 1 : .95, logos: S[i + 1].split('|').map(l => { const [n, b, m = 'mono', w = 'lado'] = l.split(' '); return [n, ...b.split(',').map(Number), m, w]; }) };
}
fs.writeFileSync(new URL('./cajas.json', import.meta.url), JSON.stringify(o));
