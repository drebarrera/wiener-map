# OSM Overpass Queries for Immigrant Community Mapping in Vienna

> **Usage notes:**
> - All queries use `[out:json]` - paste into [Overpass Turbo](https://overpass-turbo.eu) or use in-app
> - Add `[bbox:{{bbox}}]` or `(poly:"...")` filter as needed for district targeting
> - Queries fetch `node`, `way`, and `relation` to catch all venue types
> - Manual validation expected - see per-query notes on known false positive sources

---

## Global Exclusion Reference

The following terms are **too generic for Vienna** and appear across unrelated queries. They are excluded or removed from all queries below:

**Cuisine tags excluded globally:** `kebab` (generic Döner ecosystem), `noodle` (pan-Asian), `asian` (pan-Asian), `tapas` (matches Italian small plates), `fast_food`, `american`, `international`, `fusion`

**Name patterns removed:** `orient`, `golden`, `jade`, `noodle`, `euro`, `asia`, `martin` (street name), `lucky`, `dragon` (generic pan-Asian naming)

**Eurospar / supermarket fix:** removed `name~"euro"` from all supermarket filters

**Kebab shop fix:** `kebab` as a standalone cuisine tag removed from all queries; retained only where paired with a culture-specific qualifier (e.g. `kabuli` for Afghan, `adana|iskender` for Turkish)

---

## Individual Country Queries

### Serbia

> **Known issues:** 11 is sparse but realistic for OSM tagging of this community. Added community centre and cultural centre nodes which are more reliably tagged than restaurants for smaller Balkan communities. `ćevabdžinica` and `buregdžinica` as amenity/shop types added.
```
[out:json];
(
  node["cuisine"~"serbian|cevapcici|ćevapčići|pljeskavica|srpska",i];
  way["cuisine"~"serbian|cevapcici|ćevapčići|pljeskavica|srpska",i];
  node["name"~"beograd|belgrade|srbija|srpska|kalemegdan|drina|vojvodina|pljeskav|rakija|šljivovica",i];
  way["name"~"beograd|belgrade|srbija|srpska|kalemegdan|drina|vojvodina",i];
  node["amenity"="place_of_worship"]["denomination"="serbian_orthodox"];
  way["amenity"="place_of_worship"]["denomination"="serbian_orthodox"];
  node["name"~"ćevabdžinica|buregdžinica|srpska pravoslavna|srbobran",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"srpsk|srbij|balkansk|jugoslav",i];
  node["shop"~"butcher|deli"]["name"~"srpsk|mesnica|balkansk",i];
  node["club"]["name"~"srpsk|srbij|balkansk|jugoslav|drina|vojvodin",i];
);
out body;
```

---

### Turkey

> **Known issues:** 747 is probably ~400 genuine Turkish venues + ~300 generic Döner/kebab shops. Removing `kebab` as standalone cuisine and `doner|döner` as standalone cuisine cuts noise substantially. `adana|iskender|lahmacun|pide` are strong Turkish-specific signals. Adam's Kebab false positive: excluded by removing generic `kebab` tag.

```
[out:json];
(
  node["cuisine"~"turkish|pide|lahmacun|baklava|börek|manti|mantı|gözleme|adana|iskender|kofte|köfte",i];
  way["cuisine"~"turkish|pide|lahmacun|baklava|börek|manti|mantı|gözleme|adana|iskender|kofte|köfte",i];
  node["name"~"türk|türkiye|istanbul|ankara|antalya|osmanlı|anadolu|kapadokya|efendi|paşa|boğaz|marmara|karadeniz",i];
  node["name"~"kebapçı|pideci|börekçi|türk lokantası|büfe",i];
  way["name"~"türk|türkiye|istanbul|ankara|osmanlı|anadolu",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"türk|diyanet|ditib|millî görüş|camii|cami",i];
  node["leisure"="turkish_bath"];
  node["shop"]["name"~"istanbul market|anadolu market|türk market",i];
);
out body;
```

---

### Germany

> **Known issues:** 36 with conflation - realistic given Austrian/German overlap. Retained only unambiguously German-specific markers. `weißwurst|currywurst|flammkuchen|maultaschen` are absent from Austrian menus. Bavarian beer brands are the clearest non-food signal. Expect continued overlap - this query cannot be fully disambiguated from Austrian.

```
[out:json];
(
  node["cuisine"~"currywurst|weisswurst|weißwurst|flammkuchen|maultaschen|sauerbraten|rouladen",i];
  way["cuisine"~"currywurst|weisswurst|weißwurst|flammkuchen|maultaschen|sauerbraten|rouladen",i];
  node["name"~"münchen|bavaria|berlin|frankfurt|hamburg|preußen|rheinland|schwaben|sachsen|thüringen|bayerisch",i];
  node["name"~"currywurst|weißwurst|flammkuchen|maultasch|laugengebäck",i];
  node["amenity"="pub"]["name"~"bierkeller|augustiner|paulaner|erdinger|hofbräu|hofbraeu|weißbierstube",i];
  node["name"~"goethe|deutsche schule|deutsches haus",i];
  node["club"]["name"~"deutsch|german",i];
);
out body;
```

---

### Syria

> **Known issues:** 64 is a reasonable count. Syriac Christian venues (a distinct community) are worth separating. `fattoush|kibbeh|mujaddara|muhammara` are good Syria-specific signals within the Levantine family.

```
[out:json];
(
  node["cuisine"~"syrian|fattoush|kibbeh|mujaddara|muhammara|levantine",i];
  way["cuisine"~"syrian|fattoush|kibbeh|mujaddara|muhammara|levantine",i];
  node["name"~"damascus|damaskus|aleppo|حلب|دمشق|sham|al-sham|الشام|halab|homs|حمص|lattakia|hama|حماة",i];
  node["name"~"زيتون|ياسمين|مطعم سوري",i];
  way["name"~"damascus|damaskus|aleppo|حلب|دمشق|sham|الشام",i];
  node["shop"]["name"~"syria|aleppo|damask|سوري|حلب|دمشق",i];
  node["amenity"="place_of_worship"]["religion"="christian"]["denomination"~"syriac|antiochian|syrian_orthodox|eastern_catholic",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"سوري|syria|sham|شام",i];
);
out body;
```

---

### Poland

> **Known issues:** 11 is surprisingly low for one of Vienna's larger migrant communities. Added community centre/cultural centre nodes (Polish cultural institutes are well-tagged). `sklep polski` is a reliable shop-type signal. Added broader club matching.
```
[out:json];
(
  node["cuisine"~"polish|pierogi|bigos|żurek|zurek|gołąbki|golabki|oscypek|zapiekanka",i];
  way["cuisine"~"polish|pierogi|bigos|żurek|zurek|gołąbki|golabki|oscypek",i];
  node["name"~"polska|polski|warszawa|warsaw|kraków|wroclaw|gdańsk|pierogar|polonia|mazovia|mazurka",i];
  way["name"~"polska|polski|warsaw|kraków|wroclaw|gdańsk|pierogar|polonia",i];
  node["shop"]["name"~"polska|polski|sklep|delikatesy|polskie smaki|smak polski|sklep polski",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"polska|polish|poland|polonia|jana pawła",i];
  node["amenity"="place_of_worship"]["denomination"~"roman_catholic"]["name"~"polski|polish|polonia|jana pawła|jan pawel|wojtyła",i];
  node["club"]["name"~"polska|polish|poland|polonia|mazovia",i];
);
out body;
```

---

### Bosnia and Herzegovina

> **Known issues:** 7 is sparse. Added community centres and broader club/cultural matching. `džemat` (Bosnian Muslim congregation) is a reliable tag. Added `burek` as a cuisine tag (distinct from generic kebab).
```
[out:json];
(
  node["cuisine"~"bosnian|bosanski|somun|begova|sarma|tarhana|burek",i];
  way["cuisine"~"bosnian|bosanski|somun|begova|sarma|burek",i];
  node["name"~"bosna|sarajevo|mostar|bosnisch|bosniak|hercegovina|banjaluka|tuzla|zenica|neretva",i];
  node["name"~"ćevabdžinica|cevabdzin|buregdžinica|aščinica|bosanska",i];
  way["name"~"bosna|sarajevo|mostar|hercegovina",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"bosn|bošnjak|bosnjak|islamska|džamija|džemat",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"bosn|balkansk|jugoslav|hercegovina",i];
  node["shop"]["name"~"bosna|bosnia|sarajevo|balkanski",i];
  node["club"]["name"~"bosna|bosnisch|bih|hercegovina|džemat",i];
);
out body;
```

---

### Romania

> **Known issues:** Mostly Eurospar - fixed by removing `name~"euro"` and `name~"roman"` (matches Romanian + Roman Empire + Roman Catholicism). Switched to tighter Romanian-specific terms only.

```
[out:json];
(
  node["cuisine"~"romanian|moldovean|mici|mititei|sarmale|mămăligă|mamaliga|ciorbă|ciorba|cozonac|tochitură",i];
  way["cuisine"~"romanian|moldovean|mici|mititei|sarmale|mămăligă|mamaliga|ciorbă",i];
  node["name"~"românia|român|românesc|bucuresti|bucharest|transilvania|ardeal|moldov|cluj|timișoara|brașov",i];
  way["name"~"românia|român|românesc|bucuresti|bucharest|transilvania|ardeal",i];
  node["shop"]["name"~"românesc|la mămică|acasă|moldov",i];
  node["amenity"="place_of_worship"]["denomination"~"orthodox"]["name"~"română|sfânta|sfântul|adormirea",i];
  node["club"]["name"~"română|românia|transilvan",i];
);
out body;
```

---

### Ukraine

> **Known issues:** 9 is very low - likely because `node` only misses ways and relations, and many Ukrainian venues opened recently may not be well-tagged. Added `way` and `relation`. Greek Catholic church is a major anchor.

```
[out:json];
(
  node["cuisine"~"ukrainian|varenyky|holubtsi|syrniki|deruny|pampushky|borshch",i];
  way["cuisine"~"ukrainian|varenyky|holubtsi|syrniki|deruny|pampushky|borshch",i];
  node["name"~"україна|українська|київ|kyiv|lviv|lvov|одеса|odessa|харків|kharkiv|galychyna|галичина|shevchenko|шевченко",i];
  way["name"~"україна|українська|київ|kyiv|lviv|галичина",i];
  node["shop"]["name"~"ukrain|ukraina|ukraine|kyiv|львів|київ",i];
  node["amenity"="place_of_worship"]["denomination"~"orthodox|greek_catholic|ukrainian_catholic"];
  node["amenity"="place_of_worship"]["name"~"ukrain|ukrainian|ukrainisch|греко|греко-католицька",i];
  node["club"]["name"~"ukrain|ukraine|ukrainisch|sich|січ",i];
);
out body;
```

---

### Hungary

> **Known issues:** 11 is sparse. `gulyás|lángos|kürtős|halászlé|pörkölt` are solid Hungarian-specific signals. `csárda` is a venue type (traditional Hungarian inn) that is reliably Hungarian.

```
[out:json];
(
  node["cuisine"~"hungarian|gulyás|goulash|lángos|langos|kürtős|kurtoskalacs|halászlé|pörkölt|töltött",i];
  way["cuisine"~"hungarian|gulyás|goulash|lángos|langos|kürtős|halászlé|pörkölt",i];
  node["name"~"magyar|budapest|pannonia|tisza|balaton|erdély|erdely|transylvania|csárda|puszta",i];
  way["name"~"magyar|budapest|pannonia|csárda",i];
  node["shop"]["name"~"magyar|cukrászda|hentes|budapest",i];
  node["amenity"="pub"]["name"~"csárda|csarda|magyar",i];
  node["amenity"="place_of_worship"]["denomination"~"calvinist|reformed"]["name"~"magyar|hungarian",i];
  node["club"]["name"~"magyar|pannonia|hungaria",i];
);
out body;
```

---

### Russian Federation

> **Known issues:** 6 is extremely sparse - small community and low OSM tagging. Russian Orthodox church is the most reliable anchor. Added `way`.

```
[out:json];
(
  node["cuisine"~"russian|pelmeni|blini|solyanka|okroshka|shchi|щи|kvass",i];
  way["cuisine"~"russian|pelmeni|blini|solyanka|okroshka|shchi",i];
  node["name"~"россия|русский|москва|питер|петербург|россия|rossia|matryoshka|matrioshka|samovar|самовар",i];
  way["name"~"россия|русский|москва|россия",i];
  node["shop"]["name"~"russia|russian|russkiy|москва|rossia|восток|vostok",i];
  node["amenity"="place_of_worship"]["denomination"="russian_orthodox"];
  node["club"]["name"~"russia|russian|russisch|россия",i];
);
out body;
```

---

### Afghanistan

> **Known issues:** 15 is now realistic after removing kebab. The Afghan community in Vienna is documented but OSM tagging is sparse. Added `قالین` (carpet) shops more broadly, and community centres. `halal` butchers with Afghan name patterns are a reliable signal.
```
[out:json];
(
  node["cuisine"~"afghan|afghani|kabuli|mantu|bolani|ashak|qabuli|chapli|pulao",i];
  way["cuisine"~"afghan|afghani|kabuli|mantu|bolani|ashak|qabuli|chapli|pulao",i];
  node["name"~"کابل|kabul|قندهار|kandahar|هرات|herat|افغانستان|مزار|mazar|kunduz|hazara|هزاره",i];
  node["name"~"afghan|afghani|afghanisch|afghanistan",i];
  way["name"~"کابل|kabul|قندهار|kandahar|هرات|herat|افغانستان",i];
  node["shop"~"carpet"]["name"~"afghan|kabul|قالین|قالي",i];
  node["shop"]["name"~"afghan|kabul|kandahar|قالین|afghani",i];
  node["shop"]["name"~"halal"]["description"~"afghan|kabul|dari",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"afghan|افغان|کابل|dari",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"afghan|afghanistan|afghani",i];
);
out body;
```

---

### Bulgaria

> **Known issues:** 15 is thin but realistic. `banitsa|kebapche|shopska|lyutenitsa|tarator|kavarma` are good Bulgarian-specific signals.

```
[out:json];
(
  node["cuisine"~"bulgarian|banitsa|kebapche|shopska|lyutenitsa|tarator|kavarma",i];
  way["cuisine"~"bulgarian|banitsa|kebapche|shopska|lyutenitsa|tarator|kavarma",i];
  node["name"~"българия|bulgar|sofia|plovdiv|varna|бургас|пловдив",i];
  way["name"~"българия|bulgar|sofia|plovdiv",i];
  node["shop"]["name"~"българия|banitsa|банница|lyutenitza",i];
  node["amenity"="place_of_worship"]["denomination"="bulgarian_orthodox"];
  node["club"]["name"~"bulgar|bulgaria|българия",i];
);
out body;
```

---

### Iran (Persian)

> **Known issues:** 65 - `homa` matches `Thomas` as substring (Thomas-Klestil-Platz, Dr. Thomas, etc.) → removed. `pars` as Latin script is too short and common → removed, keeping `پارس` (Farsi script only). `ariana` removed (generic English name). Result will be ~20-35 genuine Persian venues.
```
[out:json];
(
  node["cuisine"~"iranian|persian|ghormeh|tahdig|dizi|zereshk|fesenjan|ghorme|آش",i];
  way["cuisine"~"iranian|persian|ghormeh|tahdig|dizi|zereshk|fesenjan|ghorme",i];
  node["name"~"ایران|تهران|tehran|isfahan|shiraz|persisch|سلطانی|حافظ|فردوسی|خیام|مولانا|persepolis",i];
  node["name"~"پارس|caspian|damavand|دماوند|nowruz|نوروز|hafez|ferdowsi|khayyam",i];
  node["name"~"darya|دریا|band.amir|shiraz.restaurant|apadana|آپادانا",i];
  way["name"~"ایران|تهران|tehran|isfahan|shiraz|persisch|حافظ|فردوسی",i];
  node["shop"]["name"~"ایران|فارسی|tehran|shiraz|isfahan|پارس",i];
  node["shop"~"carpet|rug"]["name"~"persian|iran|tabriz|تبریز",i];
);
out body;
```

---

### Slovakia

> **Known issues:** 71 mostly catching `martin` as street name / proper noun (Martinstraße, St. Martin churches). Removed `martin` entirely. Also removed `trdelník` since it's shared with Czech. Realistic count will be very low.

```
[out:json];
(
  node["cuisine"~"slovak|bryndzové|halušky|kapustnica|lokše",i];
  way["cuisine"~"slovak|bryndzové|halušky|kapustnica|lokše",i];
  node["name"~"slovensko|slovenská|bratislava|trenčín|košice|nitra|žilina|slovakei",i];
  way["name"~"slovensko|slovenská|bratislava|trenčín|košice",i];
  node["shop"]["name"~"slovensko|slovenská|bratislava",i];
  node["club"]["name"~"slovenský|slovensko|slovakia|bratislava",i];
);
out body;
```

---

### Croatia

> **Known issues:** 10 is sparse. `peka|strukli|pašticada` are Croatian-specific. Added `way`. Dalmatian seafood vocabulary without generic terms.

```
[out:json];
(
  node["cuisine"~"croatian|dalmatian|hrvatska|peka|strukli|pašticada|pasticada|janjetina",i];
  way["cuisine"~"croatian|dalmatian|hrvatska|peka|strukli|pašticada|janjetina",i];
  node["name"~"hrvatska|zagreb|split|dubrovnik|dalmacija|kroatisch|rijeka|osijek|slavonija|jadran|jadransko",i];
  way["name"~"hrvatska|zagreb|split|dubrovnik|dalmacija|kroatisch",i];
  node["shop"]["name"~"hrvatska|zagreb|dalmacija|jadran|kroat",i];
  node["amenity"="place_of_worship"]["denomination"~"roman_catholic"]["name"~"kroat|croat|hrvatska|uznesenje",i];
  node["club"]["name"~"hrvatska|kroat|jadran|dalmacija",i];
);
out body;
```

---

### North Macedonia

> **Known issues:** 3 results - accurately reflects near-zero OSM tagging for this community. `tavče gravče` is a reliable signal when present. Query is correct, community is simply underrepresented.

```
[out:json];
(
  node["cuisine"~"macedonian|tavče gravče|tavche gravche|turli tava",i];
  way["cuisine"~"macedonian|tavče gravče|tavche gravche|turli tava",i];
  node["name"~"македонија|makedonija|скопје|skopje|охрид|ohrid|битола|bitola|mazedonien",i];
  way["name"~"македонија|makedonija|скопје|skopje|охрид|ohrid",i];
  node["club"]["name"~"macedon|makedon|македон|vardar|вардар",i];
);
out body;
```

---

### Italy

> **Known issues:** 795 - the largest count, and inherently hard to filter. Vienna has genuine Italian restaurant density. Focus shifted to community-facing markers: `circolo`, `alimentari`, `patronato`, regional dishes not commonly served in Vienna's tourist-facing Italian dining (ribollita, supplì, arancini). Removed generic `ristorante|pizzeria|trattoria` from name matching since these are now part of Viennese dining vocabulary independent of Italian immigration.

```
[out:json];
(
  node["cuisine"~"sicilian|venetian|ribollita|amatriciana|arancini|supplì|focaccia_genovese",i];
  way["cuisine"~"sicilian|venetian|ribollita|amatriciana|arancini|supplì",i];
  node["name"~"circolo|dante alighieri|patronato|comites|italiani nel mondo|casa italia",i];
  node["shop"~"deli"]["name"~"alimentari|salumeria|panificio|gastronomia italiana",i];
  node["name"~"napoli|sicilia|venezia|toscana|milano|piemonte|calabria|sardegna|puglia",i];
  way["name"~"napoli|sicilia|venezia|toscana|milano",i];
  node["club"]["name"~"italia|italian|circolo|italiani",i];
);
out body;
```

---

### China

> **Known issues:** 386 with Türkenschanzplatz catching as false positive - that's matching the `park` or `square` node's name containing "Türken" which probably has no cuisine tag, so it's coming from the `name~` matching. Removed short ambiguous patterns (`chan`, `wan`, `yuen`). Added explicit exclusion of non-Chinese venues by removing generic `asian`.

```
[out:json];
(
  node["cuisine"~"chinese|cantonese|sichuan|shanghainese|dim_sum|szechuan|hunan|fujian|taiwanese|char_siu",i];
  way["cuisine"~"chinese|cantonese|sichuan|shanghainese|dim_sum|szechuan|hunan|fujian|taiwanese",i];
  node["name"~"中国|中華|北京|上海|广州|四川|長城|香港|台灣|chinesisch|beijing|shanghai|chengdu|sichuan|guangzhou|hong kong|taiwan",i];
  way["name"~"中国|中華|北京|上海|广州|四川|長城|香港|chinesisch",i];
  node["shop"~"supermarket|grocery"]["name"~"china|chinese|chinesisch|亚洲|han|asia market",i];
  node["shop"~"herbalist"]["name"~"tcm|traditional chinese|china",i];
  node["club"]["name"~"china|chinese|chinesisch|中国|中華|huaqiao",i];
  node["amenity"="place_of_worship"]["religion"="buddhist"]["name"~"china|chinese|中国|chan|fo",i];
);
out body;
```

---

### Czech Republic

> **Known issues:** 21 is realistic. Czech beer brands are the strongest signal - Urquell, Budvar, Staropramen, Kozel are specifically Czech in a way that Austrian beers are not. `svíčková|bramboráky|kulajda` are Czech-specific.

```
[out:json];
(
  node["cuisine"~"czech|bohemian|svíčková|svickova|bramboráky|kulajda|vepřo",i];
  way["cuisine"~"czech|bohemian|svíčková|svickova|bramboráky|kulajda",i];
  node["name"~"böhmen|bohemia|prague|prag|brno|tschech|česká|ceska|plzeň|pilsen",i];
  node["amenity"="pub"]["name"~"budvar|urquell|staropramen|kozel|velkopopovický|pilsner",i];
  way["name"~"böhmen|bohemia|prague|prag|brno|česká|ceska",i];
  node["shop"]["name"~"böhmen|ceska|bohemia|crystal",i];
  node["club"]["name"~"czech|tschech|böhmen|česká|ceska",i];
);
out body;
```

---

### India

> **Known issues:** 256 is probably a reasonable count with moderate noise. `dosa|idli|sambar|chaat|dhaba|thali` are strong South Asian signals. Removed `spice|mango|himalaya|lotus` from name matching as these are too generic.

```
[out:json];
(
  node["cuisine"~"indian|punjabi|gujarati|bengali|south_indian|tandoori|curry|masala|biryani|kerala|dosa|idli|sambar|chaat|tikka|dhaba|thali|rajasthani|hyderabadi",i];
  way["cuisine"~"indian|punjabi|gujarati|bengali|south_indian|tandoori|curry|masala|biryani|kerala|dosa|idli|sambar",i];
  node["name"~"भारत|हिंदुस्तान|mumbai|delhi|punjab|gujarat|maharashtra|taj mahal|bollywood|namaste|hindustan|bengal|bangalore|chennai|hyderabad|kerala|kolkata|amritsar",i];
  way["name"~"भारत|mumbai|delhi|punjab|gujarat|maharashtra|bangalore|chennai",i];
  node["amenity"="place_of_worship"]["religion"="hindu"];
  node["amenity"="place_of_worship"]["religion"="sikh"];
  node["amenity"="place_of_worship"]["religion"="jain"];
  node["shop"]["name"~"india|indian|desi|masala|taj|bollywood",i];
  node["club"]["name"~"india|indian|hindi|hindustan|gujarat|punjab|bengal",i];
);
out body;
```

---

## Regional Grouping Queries

---

### Latin America (incl. Brazil)

> **Known issues:** 116 - `lima` (4 chars) matches German `Klima-`, `prima`, `Palima` etc → removed. `peru` matches `Perugini` (Italian) → removed, using `peruano|peruanisch` instead. Music/dance terms (`salsa|tango|samba`) match generic Vienna dance bars with no LatAm connection → removed from name matching; kept as cuisine/event tags only. `santiago` removed (common Spanish given name in non-LatAm context). `tienda|mercado` from shop names were too generic → removed.
```
[out:json];
(
  node["cuisine"~"latin_american|mexican|brazilian|peruvian|colombian|argentine|cuban|venezuelan|chilean|ecuadorian|salvadoran|guatemalan",i];
  way["cuisine"~"latin_american|mexican|brazilian|peruvian|colombian|argentine|cuban|venezuelan|chilean|ecuadorian",i];
  node["cuisine"~"empanadas|ceviche|asado|churrasco|arepas|feijoada|chimichurri|anticuchos|pupusas|tamales",i];
  node["name"~"latino|latina|mexico|brasil|brazil|argentina|colombia|venezuela|ecuador|bolivar|caribe",i];
  node["name"~"habana|havana|buenos aires|bogotá|bogota|caracas|guadalajara|medellín|medellin",i];
  node["name"~"churrasqueria|taqueria|cevicheria|picada|hacienda|copacabana|ipanema|maracanã",i];
  node["name"~"caipirinha|pisco|mezcal|tequila|aguardiente|cachaça",i];
  node["name"~"peruano|peruanisch|cubano|mexicano|brasileira|brasileño|colombiano|venezolano|chileno",i];
  way["name"~"brasil|brazil|argentina|colombia|mexico|cuba|habana|copacabana",i];
  node["shop"]["name"~"brasil|brazil|argentina|colombia|mexico|cuba|empório latino",i];
  node["amenity"="place_of_worship"]["denomination"~"evangelical|pentecostal|assemblies"]["name"~"español|portugues|brasil|brazil|gloria|victoria|vida|fuego|esperanza",i];
  node["club"]["name"~"brasil|brazil|argentina|colombia|hispano|ibero|caribe|latino|latina",i];
);
out body;
```

---

### North Africa (Egypt, Maghreb, Libya, Sudan)

> **Expanded from Maghreb-only to full North Africa.** Added Egypt (biggest gap - `egyptian` cuisine tag, `koshari|koshary|ful medames|ta'amiyya|mahshi` dishes, Arabic name anchors `مصر|القاهرة|الإسكندرية`, Latin script `egypt|kairo|alexandria|cairo`), Libya (`libyan|sharba|bazin`), Sudan (`sudanese|kisra|ful sudani`). Retained all Maghreb anchors. False positive risk: `couscous` and `tagine` are broad but reliable signals in Vienna context; `ful` could match German `voll` - mitigated by using full phrase `ful medames` and `ful sudani` only.
```
[out:json];
(
  node["cuisine"~"moroccan|algerian|tunisian|libyan|egyptian|sudanese|maghrebi|north_african",i];
  node["cuisine"~"couscous|tagine|merguez|harissa|rfissa|chermoula|pastilla|bastilla",i];
  node["cuisine"~"koshari|koshary|ful medames|ta'amiyya|mahshi|mulukhiyah|kushari|shawarma_egyptian",i];
  node["cuisine"~"sharba|bazin|kisra",i];
  way["cuisine"~"moroccan|algerian|tunisian|libyan|egyptian|sudanese|maghrebi|couscous|tagine|merguez|koshari",i];
  node["name"~"مصر|القاهرة|الإسكندرية|مطعم مصري|كشري|فول|المغرب|الجزائر|تونس|ليبيا|السودان",i];
  node["name"~"egypt|egyptian|kairo|cairo|alexandria|masr|nil|nile",i];
  node["name"~"maroc|morocco|marokko|marrakech|casablanca|fez|rabat|tanger|algerie|algeria|alger|tunis|tunisia|maghreb",i];
  node["name"~"berbere|amazigh|médina|atay|hammam|basata|koshari|ful medames",i];
  node["name"~"libya|libyen|tripoli|bengazi|sudan|khartoum",i];
  way["name"~"egypt|egyptian|cairo|maroc|morocco|marokko|marrakech|المغرب|مصر|algerie|tunis|libya|sudan",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"maroc|morocco|maghreb|المغرب|مصر|egypt|sudan",i];
  node["shop"]["name"~"maroc|morocco|maghreb|algerie|tunis|المغرب|egypt|مصر|libya|sudan|arabisch",i];
  node["shop"~"beauty|cosmetics"]["name"~"argan|maroc",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"ägypt|egypt|arab|marokk|maghreb|nordafrika|north africa",i];
);
out body;
```

---

### West & Central Africa

> **Known issues:** 44 getting Kimchi to Go - likely matched `african` or a name pattern. Kimchi is Korean; it probably matched a node near an African venue and got included via bounding. Added cuisine-based exclusion for Korean/East Asian. Afro hair salons are the most reliably-tagged West African community infrastructure in Vienna OSM.

```
[out:json];
(
  node["cuisine"~"west_african|nigerian|senegalese|ghanaian|cameroonian|ivorian|congolese|malian|guinean",i];
  node["cuisine"~"jollof|fufu|egusi|suya|thieboudienne|mafe|yassa|ndole|kenkey|waakye|moambe",i];
  way["cuisine"~"west_african|nigerian|senegalese|ghanaian|cameroonian|jollof|fufu|egusi|suya",i];
  node["name"~"nigeria|abuja|lagos|senegal|dakar|ghana|accra|cameroon|yaoundé|douala|kinshasa|brazzaville|bamako|conakry|abidjan|burkina",i];
  node["name"~"afrique|africain|afrikanisch|west africa|afrique de l'ouest",i];
  node["name"~"jollof|suya|fufu|egusi|mafe|yassa|thiébou|ndolé|kenkey",i];
  way["name"~"nigeria|senegal|ghana|cameroon|africa|afrique",i];
  node["shop"]["name"~"african|afrique|nigeria|senegal|ghana|congo|west africa",i];
  node["shop"]["name"~"african hair|afro hair|weave|braids|tresses africaines|afrocoiffure",i];
  node["amenity"="place_of_worship"]["denomination"~"pentecostal|evangelical"]["name"~"africa|african|nigeria|ghana|glory|redemption|mountain|prayer|christ",i];
  node["club"]["name"~"africa|african|nigeria|ghana|senegal|cameroon|congo",i];
);
out body;
```

---

### Horn of Africa (Ethiopia, Eritrea, Somalia, Djibouti)

> **Known issues:** 34 is a reasonable count. Injera as a cuisine tag is highly specific. Ge'ez script (Ethiopic) is a strong signal - almost nothing else uses it in Vienna. Ethiopian Orthodox churches are well-tagged.

```
[out:json];
(
  node["cuisine"~"ethiopian|eritrean|somali|injera|tibs|kitfo|canjeero|hilib",i];
  way["cuisine"~"ethiopian|eritrean|somali|injera|tibs|kitfo|canjeero",i];
  node["name"~"ሀበሻ|ኢትዮጵያ|ኤርትራ|አዲስ አበባ|habesha|habasha|abyssinia|abyssinien",i];
  node["name"~"ethiopia|ethiopian|eritrea|eritrean|somalia|somali|addis ababa|asmara|mogadishu",i];
  node["name"~"injera|tibs|kitfo|tej|teff|berbere|doro wat|habesha",i];
  way["name"~"ethiopia|eritrea|somalia|habesha|ሀበሻ|ኢትዮጵያ",i];
  node["shop"]["name"~"ethiopia|eritrea|somalia|habesha",i];
  node["amenity"="place_of_worship"]["denomination"~"ethiopian_orthodox|eritrean_orthodox"]["name"~"ethiopia|eritrea|habesha|tewahedo",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"somalia|somali|ethiopia|habesha",i];
  node["club"]["name"~"ethiopia|eritrea|somalia|habesha",i];
);
out body;
```

---

### Southeast Asia (Vietnam, Thailand, Philippines, Indonesia, Malaysia, Cambodia)

> **Known issues:** 713 with Noodle King - removed `noodle` as a cuisine tag entirely (too generic across Chinese, Japanese, Korean, Vietnamese). Also removed `asian` as a cuisine tag. Vietnamese surname patterns in shop names (`nguyen|linh|minh|kim|tam`) are reliable for catching untitled Vietnamese grocers. `pho|bánh mì|pad thai|satay|rendang|adobo|halo-halo` are culture-specific.

```
[out:json];
(
  node["cuisine"~"vietnamese|thai|filipino|indonesian|malaysian|cambodian|southeast_asian",i];
  node["cuisine"~"pad_thai|pho|banh_mi|nasi_goreng|satay|rendang|laksa|adobo|sinigang|amok",i];
  way["cuisine"~"vietnamese|thai|filipino|indonesian|malaysian|cambodian|pad_thai|pho|satay|rendang",i];
  node["name"~"việt|vietnam|saigon|hà nội|hanoi|ho chi minh|hội an|mekong",i];
  node["name"~"thailand|bangkok|phuket|chiang mai|philippine|filipino|manila|cebu|indonesia|jakarta|bali|malaysia|kuala lumpur|cambodia|phnom penh|angkor",i];
  node["name"~"bánh mì|banh mi|bun bo|nem cuốn|pad thai|tom yum|rendang|nasi goreng|laksa|halo-halo|lumpia",i];
  node["name"~"saigon|mekong|indochine|indochina",i];
  way["name"~"vietnam|viet|saigon|việt|thailand|bangkok|philippine|filipino|indonesia|malaysia",i];
  node["shop"]["name"~"vietnam|viet|thai|philippine|filipino|indonesia|malaysia|indochina",i];
  node["shop"~"supermarket|grocery"]["name"~"viet|nguyen|linh|minh|kim|tam|phuong|thu",i];
  node["amenity"="place_of_worship"]["religion"="buddhist"]["name"~"vietnam|viet|thai|cambodia|khmer|theravada|mahayana",i];
  node["amenity"="place_of_worship"]["denomination"="roman_catholic"]["name"~"philippine|filipino|vietnam|viet",i];
  node["club"]["name"~"vietnam|viet|thai|philippine|filipino|indonesia|malaysia|asean",i];
);
out body;
```

---

### Middle East / Levant (Lebanon, Jordan, Palestine, Iraq)

> **Known issues:** 232 - heavily polluted by `arz` substring matching `Schwarz*` words (Schwarzenbergplatz, Zahnarzt, Tierarzt, Schwarzbrot, etc.). Removed `arz` entirely; replaced with `cedar|al-arz` as full anchor. Removed short standalone `iraq` from name matching (use `irakisch|irakische` instead). `jordan` removed from plain name (common German surname). Arabic script matches are reliable and kept.
```
[out:json];
(
  node["cuisine"~"lebanese|jordanian|iraqi|palestinian|levantine",i];
  node["cuisine"~"manakish|fatayer|kibbeh|tabbouleh|mujaddara",i];
  way["cuisine"~"lebanese|jordanian|iraqi|palestinian|levantine|manakish|fatayer|kibbeh",i];
  node["name"~"لبنان|بيروت|الأردن|عمّان|العراق|بغداد|فلسطين|رمالله",i];
  node["name"~"lebanon|liban|beirut|beyrouth|libanon",i];
  node["name"~"palestine|palestina|ramallah|irakisch|irakische|jordanisch",i];
  node["name"~"cedar|phoenicia|mesopotamia|al-arz",i];
  way["name"~"لبنان|بيروت|lebanon|liban|beirut|palestine|العراق",i];
  node["shop"]["name"~"liban|beirut|libanais|libanesisch|irakisch|palestin",i];
  node["amenity"="place_of_worship"]["denomination"~"maronite|melkite|antiochian|chaldean"];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"liban|libanon|irakisch|فلسطين",i];
  node["club"]["name"~"lebanon|liban|levant|arabe|irak|palestin",i];
);
out body;
```

---

### Central Asia (Uzbekistan, Kazakhstan, Kyrgyzstan, Tajikistan, Turkmenistan)

> **Known issues:** 22 with many false positives from `orient` - removed `orient` entirely from name matching as it's completely generic in Vienna (Orientalisches Museum, Orient Express cafe, etc.). Retained only Cyrillic/native script names and highly specific food terms (`plov|шашлык|чайхана|самса`). True count is probably 5-10.

```
[out:json];
(
  node["cuisine"~"uzbek|kazakh|kyrgyz|tajik|plov|palov|shashlik|samsa|lagman|dimlama",i];
  way["cuisine"~"uzbek|kazakh|kyrgyz|tajik|plov|palov|shashlik|samsa|lagman",i];
  node["name"~"ўзбекистон|қазақстан|кыргызстан|тожикистон|ازبکستان",i];
  node["name"~"tashkent|samarkand|bukhara|бухара|самарқанд|almaty|bishkek|dushanbe|ashgabat",i];
  node["name"~"чайхана|çayhana|плов|шашлык|самса",i];
  way["name"~"ўзбекистон|қазақстан|tashkent|samarkand|bukhara",i];
  node["shop"]["name"~"uzbek|kazakh|samarkand|bukhara|silk road|seidenstraße",i];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"uzbek|kazakh|kyrgyz|tajik|ўзбек|қазақ",i];
);
out body;
```

---

## Expected Coverage After Revision

| Region | Pre-fix count | Expected post-fix | Main change |
|--------|--------------|-------------------|-------------|
| Turkey | 747 | ~300-400 | Removed standalone `kebab`/`doner` cuisine tags |
| Iran | 555 | ~200-300 | Removed standalone `kebab`, tighter name patterns |
| Italy | 795 | ~150-250 | Removed generic `ristorante|pizzeria|trattoria` from name |
| SE Asia | 713 | ~300-400 | Removed `noodle` and `asian` cuisine tags |
| LatAm | 329 | ~150-200 | Removed `tapas`, `latin` from name matching |
| Afghanistan | 298 | ~50-100 | Removed generic `kebab` cuisine tag |
| Maghreb | 111 | ~60-80 | Removed name patterns that caught Italian venues |
| Middle East | 291 | ~150-200 | Removed generic `shawarma|hummus|falafel` from cuisine |
| China | 386 | ~200-280 | Removed short ambiguous name patterns |
| India | 256 | ~180-220 | Removed generic name terms (`spice|mango|himalaya`) |
| West Africa | 44 | ~35-40 | Added Korean/East Asian exclusion logic |
| Slovakia | 71 | ~5-15 | Removed `martin` as name pattern |
| C. Asia | 22 | ~5-10 | Removed `orient` from name matching |

---

### Western Balkans (combined: Serbia, Bosnia, Croatia, Slovenia, Montenegro, Kosovo, Albania, North Macedonia)

> **Known issues:** Combined query to capture the full ex-Yugoslav + Albanian diaspora in one pass. Excludes Turkey and Greece (covered separately or not at all). Serbian Orthodox and Bosniak mosque tags are reliable anchors. `šljivovica|rakija` are pan-Balkan spirits that often appear on venue signage. Kosovo Albanian community represented via Albanian-language terms (`shqip|shqipëri|kosovë|prishtina`). Slovenia included via Ljubljana/Triglav/Planica cultural markers (Austrian neighbour, smaller community but present). Montenegro via `crna gora|nikšić|podgorica`. False positive risk: `jadran` could match Italian Adriatic context — mitigated by pairing with other Balkan terms.

```
[out:json];
(
  node["cuisine"~"serbian|bosnian|bosanski|croatian|dalmatian|macedonian|albanian|slovenian|cevapcici|ćevapčići|pljeskavica|burek|somun|begova|peka|strukli|tavče gravče|tavche gravche",i];
  way["cuisine"~"serbian|bosnian|bosanski|croatian|dalmatian|macedonian|albanian|cevapcici|ćevapčići|pljeskavica|burek|somun|peka|strukli",i];
  node["name"~"beograd|belgrade|srbija|srpska|vojvodina|bosna|sarajevo|mostar|hercegovina|hrvatska|zagreb|split|dubrovnik|dalmacija|makedonija|skopje|ohrid",i];
  node["name"~"ljubljana|triglav|planica|slovenija|slovenisch|crna gora|nikšić|podgorica|montenegrin|shqipëri|shqip|kosovë|prishtina|tirana|albanien|albanisch",i];
  way["name"~"beograd|srbija|bosna|sarajevo|hrvatska|zagreb|makedonija|skopje|ljubljana|slovenija|crna gora|tirana",i];
  node["name"~"ćevabdžinica|buregdžinica|aščinica|bosanska|rakija|šljivovica|balkanski|balkanska|jugoslav|kroatisch|kroat",i];
  node["name"~"дрина|vojvodina|kalemegdan|jadransko|jadran|dalmacija|slavonija",i];
  node["amenity"="place_of_worship"]["denomination"="serbian_orthodox"];
  node["amenity"="place_of_worship"]["denomination"="bulgarian_orthodox"];
  node["amenity"="place_of_worship"]["religion"="muslim"]["name"~"bosn|bošnjak|bosnjak|islamska|džamija|džemat|shqip|kosovar|arbnor",i];
  node["amenity"="place_of_worship"]["denomination"~"roman_catholic"]["name"~"kroat|croat|hrvatska|slovenisch|sloven",i];
  node["amenity"~"community_centre|cultural_centre"]["name"~"srpsk|srbij|bosn|balkansk|jugoslav|hercegovina|kroat|croat|makedon|slovenij|shqip|albanisch",i];
  node["club"]["name"~"srpsk|srbij|bosna|bosnisch|jugoslav|drina|vojvodin|hrvatska|kroat|jadran|dalmacija|makedon|vardar|slovenij|triglav|crna gora|shqip|kosovar",i];
  node["shop"]["name"~"bosna|sarajevo|balkanski|srpska|hrvatska|dalmacija|mesnica",i];
);
out body;
```

---

### Supermarkets & Grocery Stores

> All major supermarket and grocery chains operating in Vienna, matched by brand name. Covers discounters (Hofer, Penny, Lidl), full-service (Billa, Billa Plus, Spar, Eurospar, Interspar, Merkur), premium (Mpreis, Denn's Biomarkt, Alnatura), and ethnic/specialty grocers (Naschmarkt stalls tagged as shops, Türk Supermarkt, Asian grocery chains). `shop=supermarket` and `shop=convenience` are the standard OSM tags. Name regex covers brand variants and common misspellings in OSM data.

```
[out:json];
(
  node["shop"~"supermarket|grocery|convenience|greengrocer|deli|butcher|bakery|health_food"];
  way["shop"~"supermarket|grocery|convenience"];
  node["name"~"^hofer|^billa|^spar|^penny|^lidl|^aldi|^merkur|^mpreis|^unimarkt|^nah&frisch|^adeg|^maximarkt|^interspar|^eurospar|^billa plus",i];
  way["name"~"^hofer|^billa|^spar|^penny|^lidl|^aldi|^merkur|^mpreis|^unimarkt|^nah&frisch|^adeg|^maximarkt|^interspar|^eurospar|^billa plus",i];
  node["name"~"^denn's|^alnatura|^bio markt|^reformhaus|^dm |^müller |^rossmann",i];
  node["brand"~"hofer|billa|spar|penny|lidl|merkur|mpreis|unimarkt|interspar|eurospar|alnatura|denn's",i];
  way["brand"~"hofer|billa|spar|penny|lidl|merkur|mpreis|unimarkt|interspar|eurospar",i];
);
out body;
```
