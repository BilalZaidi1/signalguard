// The words stores use for the steps of a checkout, in the languages SignalGuard's customers sell in.
// Each list is one regex source, so the same words run in Node and inside the page (page.evaluate
// takes the source as an argument). Patterns match the start of a trimmed, lower-cased label.

/**
 * Accents dropped ("sélectionner" → "selectionner"), so a label typed without them still matches.
 * Word lists and labels are both folded; in the page, fold a label the same way before testing it.
 */
export function foldAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

const alt = (words: string[]) => foldAccents(words.join("|"));

/** "Add to cart" buttons. Wishlist, compare and quick-add buttons are excluded separately. */
export const ADD_TO_CART_SOURCE = `^(${alt([
  // English
  "add to (shopping |my )?(cart|bag|basket|trolley)",
  "add (item|product)s? to (cart|bag|basket)",
  "add\\b(?! to (wish|fav|compare|list|registry|collection|routine|board|order|gift))",
  // German
  "in den (warenkorb|einkaufswagen|korb)",
  "(zum|in den) warenkorb hinzufügen",
  "in die (einkaufs)?tasche",
  "hinzufügen",
  // French
  "ajouter (au|à mon|a mon|dans le) (panier|sac)",
  "ajouter",
  // Spanish
  "(añadir|agregar|anadir|añade|agrega) (al|a la|a mi) (carrito|cesta|bolsa|cesta de la compra)",
  "(añadir|agregar)",
  // Italian
  "aggiungi (al|alla|nel) (carrello|borsa|shopping bag)",
  "aggiungi",
  // Portuguese
  "adicionar (ao|à|a) (carrinho|sacola|cesto|cesta)",
  "adicionar",
  "colocar no carrinho",
  // Dutch
  "(in|toevoegen aan|voeg toe aan|in de|in mijn) (de |mijn )?(winkelwagen(tje)?|winkelmand(je)?)",
  "toevoegen",
  // Polish, Czech, Slovak
  "(dodaj )?do koszyka",
  "(přidat |vložit )?do košíku",
  "(pridať |vložiť )?do košíka",
  // Nordic
  "(lägg|lagg) i (varukorg(en)?|kundvagn(en)?)",
  "(læg|tilføj) (i|til) (indkøbs)?kurv(en)?",
  "legg i (handle)?kurv(en)?",
  "lisää (ostos)?koriin",
  // Hungarian, Romanian, Turkish, Greek
  "kosárba",
  "(adaugă|adauga) (în|in) (coș|cos|coşul|cosul)",
  "sepete ekle",
  "προσθήκη στο καλάθι",
  // Cyrillic
  "(добавить )?в корзину",
  "(додати )?(в|до) кошик(а)?",
  // Arabic, Hebrew
  "(أضف|اضف|إضافة|اضافة|أضيفي) (إلى|الى|في|ل)\\s?(السلة|عربة التسوق|الحقيبة|سلة)",
  "(הוסף|הוספה|הוסיפי) ל?סל",
  // Asian
  "カートに(入れる|追加)",
  "(加入|添加到|加到)(购物车|購物車)",
  "장바구니( 담기|에 담기| 추가)",
  "(tambah|masukkan|tambahkan) (ke )?(keranjang|troli|tas)",
  "thêm vào giỏ",
  "(หยิบใส่|เพิ่มลง|ใส่)ตะกร้า",
])})`;

/** Buy-now buttons skip the cart (Shopify's "Buy it now"); used only when no add-to-cart button exists. */
export const BUY_NOW_SOURCE = `^(${alt([
  "buy (it )?now", "jetzt kaufen", "acheter (maintenant)?", "comprar( ahora| ya)?", "compra (ora|adesso)", "koop nu", "kup teraz",
  "köp( nu)?", "køb( nu)?", "kjøp( nå)?", "osta( nyt)?", "koupit", "купить", "اشتر(ي)? الآن",
])})`;

/** Not an add-to-cart button, even when it starts with "add". */
export const NOT_ADD_SOURCE =
  "wish|favou?rite|merken|merkliste|souhait|favori|deseo|desideri|verlanglijst|ulubion|önskelista|ønskeliste|toivelista|compare|vergleich|comparer|quick|schnell|rapide|notify|benachrichtig|alert|registry|sample|probe|engraving|gravur|gift ?wrap|geschenk|review|bewert|avis|subscribe|abonn|newsletter|coupon|gutschein|promo|address|adresse";

/** Checkout buttons and links on the cart page or in the cart drawer. */
export const CHECKOUT_SOURCE = `^(${alt([
  // English
  "(proceed|continue|go|move on) to (secure )?(checkout|check out|payment)",
  "(proceed|continue|go) to (shipping|delivery|address|details)",
  "(secure |express )?check ?out( now| securely)?",
  "checkout",
  "begin checkout",
  // German
  "(weiter |direkt )?zur kasse",
  "weiter zu(r)? (zahlung|lieferung|versand|adresse|bezahlung)",
  "zur (zahlung|bezahlung)",
  "zum checkout",
  "kasse",
  "zur bestellung",
  // French
  "(passer|valider) (la |ma |à la |au )?(commande|paiement|panier)",
  "commander",
  "procéder au paiement",
  "(continuer|passer) (vers |à )?(la )?(livraison|paiement)",
  "finaliser (ma |la )?commande",
  // Spanish, Portuguese
  "tramitar( el)? pedido",
  "finalizar( la)? (compra|pedido)",
  "(ir a|proceder al?) (pagar|pago|caja|checkout)",
  "continuar (con la compra|al pago|para pagamento|para o checkout)",
  "continuar (al|con el) (envío|pago)",
  "fechar pedido",
  "ir para o (checkout|pagamento)",
  // Italian
  "procedi (all'?acquisto|al checkout|al pagamento|con l'?ordine|all'?ordine)",
  "(procedi|continua) (alla|con la) (spedizione|consegna)",
  "(vai alla )?cassa",
  "concludi (l'?)?ordine",
  // Dutch
  "afrekenen",
  "(verder|doorgaan) (naar|met) (afrekenen|bestellen|de kassa|bezorging)",
  "ik ga (bestellen|afrekenen)",
  "nu bestellen",
  "naar (de )?kassa",
  "bestellen",
  // Polish, Czech, Slovak
  "(przejdź|przejdz) do (kasy|realizacji zamówienia|realizacji zamowienia|zamówienia|zamowienia|płatności|dostawy)",
  "do kasy",
  "(pokračovat )?(k pokladně|do pokladny)",
  "(pokračovať )?(k pokladni|do pokladne)",
  // Nordic
  "(gå |fortsätt |vidare )?till kassan",
  "(gå |fortsätt |vidare )?till (frakt|betalning|leverans)( och (frakt|betalning|leverans))?",
  "(gå |fortsæt |videre )?til kassen",
  "(gå |fortsæt |videre |fortsett )?til (levering|betaling|fragt|frakt)( og (levering|betaling|fragt|frakt))?",
  "kassa",
  "kassen",
  "(siirry |jatka )?kassalle",
  // Hungarian, Romanian, Turkish, Greek
  "(tovább a )?pénztár(hoz)?",
  "(finalizează|finalizeaza) comanda",
  "(sepeti onayla|ödemeye geç|alışverişi tamamla)",
  "ολοκλήρωση (αγοράς|παραγγελίας)",
  "ταμείο",
  // Cyrillic
  "(перейти к )?оформлени(ю|е) заказа",
  "оформить( заказ)?",
  "оформити( замовлення)?",
  // Arabic, Hebrew
  "(إتمام|اتمام|إكمال|اكمال) (الشراء|الطلب|عملية الشراء)",
  "(متابعة|الذهاب|انتقل) (إلى|الى|ل)?\\s?(الدفع|السداد)",
  "الدفع",
  "(המשך |מעבר )?ל?תשלום",
  "קופה",
  // Asian
  "(レジに進む|ご?購入手続きへ)",
  "(去|前往)?(结算|結帳|结账)",
  "(주문하기|구매하기)",
  "(lanjut ke |lanjutkan ke )?(pembayaran|checkout)",
  "thanh toán",
  "ชำระเงิน",
])})`;

/** Express payment buttons: they open a payment sheet instead of the store's checkout page. */
export const EXPRESS_PAY_SOURCE = alt(["paypal", "apple ?pay", "google ?pay", "g ?pay", "shop ?pay", "amazon ?pay", "klarna", "afterpay", "clearpay", "venmo", "meta ?pay", "ideal", "sofort", "bancontact"]);

/** Words for the cart itself: link texts, aria-labels and URL path segments. */
export const CART_WORD_SOURCE = alt([
  "cart", "basket", "bag", "trolley", "warenkorb", "einkaufswagen", "panier", "carrito", "cesta", "bolsa", "carrello", "carrinho",
  "sacola", "winkelwagen(tje)?", "winkelmand(je)?", "winkeltas", "koszyk", "košík", "varukorg", "kundvagn", "kurv", "handlekurv", "handlevogn",
  "handlepose", "indkøbskurv", "indkøbsvogn", "indkøbspose", "einkaufskorb", "einkaufstasche", "shoppingbag", "shoppingcart", "ostoskassi",
  "ostoskori", "kosár", "coș", "cos", "sepet", "καλάθι", "корзина", "кошик", "السلة", "عربة", "סל", "カート", "购物车", "購物車",
  "장바구니", "keranjang", "troli", "giỏ hàng", "ตะกร้า",
]);

/** A cart page URL path. */
export const CART_PATH_SOURCE = `(\\/(${alt([
  "cart", "basket", "bag", "shopping-?bag", "shopping-?cart", "warenkorb", "panier", "carrito", "cesta", "carrello", "carrinho", "sacola",
  "winkelwagen(tje)?", "winkelmand(je)?", "koszyk", "kosik", "varukorg(en)?", "kundvagn(en)?", "kurv", "handlekurv", "indk(o|ø)bskurv",
  "ostoskori", "sepet", "cos", "kosar", "einkaufswagen", "trolley",
])})(\\.php|\\.html?)?(\\/|$|\\?|#))|Cart-Show|checkout\\/cart|route=checkout\\/cart|controller=cart`;

/** A sign-in or registration gate that stops a guest from reaching checkout. */
export const LOGIN_GATE_SOURCE = alt([
  "log ?in", "sign ?in", "register", "create (an |your )?account", "anmelden", "einloggen", "registrieren", "konto erstellen",
  "connexion", "se connecter", "identifiez-vous", "créer (un|votre) compte", "iniciar sesión", "inicia sesión", "regístrate",
  "crear (una )?cuenta", "accedi", "registrati", "inloggen", "registreren", "zaloguj", "zarejestruj", "logga in", "log ind",
  "logg inn", "kirjaudu", "přihlásit", "giriş yap",
]);

/** Cookie banner accept buttons, for banners the CMP registry doesn't know. */
export const ACCEPT_COOKIES_SOURCE = `^(${alt([
  "accept( all)?( cookies)?", "allow( all)?( cookies)?", "i accept", "i agree", "agree( and (close|continue))?", "ok(ay)?,? (got it|i agree)",
  "got it", "accept & close", "accept and close", "yes,? i('m| am) happy", "alle (cookies )?(akzeptieren|zulassen|erlauben)", "akzeptieren",
  "zustimmen", "einverstanden", "tout accepter", "accepter( tout| et (fermer|continuer))?", "j'accepte", "aceptar( todo| todas| cookies)?",
  "acepto", "accetta( tutti| tutto)?", "accetto", "alles (accepteren|toestaan)", "accepteren", "akkoord", "zaakceptuj( wszystkie)?",
  "akceptuj(ę)?( wszystkie)?", "zgadzam się", "acceptera( alla)?", "godkänn alla", "tillåt alla", "acceptér( alle)?", "accepter alle",
  "tillad alle", "godta alle", "godkjenn alle", "hyväksy( kaikki)?", "přijmout( vše)?", "souhlasím", "elfogad(om)?( mindet)?",
  "accept(ă)? toate", "kabul et", "αποδοχή( όλων)?", "принять( все)?", "согласен", "(قبول|موافق)", "すべて(受け入れる|同意)", "同意",
  "(全部)?接受", "모두 (허용|동의)",
])})`;

/** A guest-checkout choice on a sign-in step between cart and checkout. */
export const GUEST_CHECKOUT_SOURCE = alt([
  "(continue|checkout|check out|proceed|shop|buy|order|pay) as (a )?guest", "guest checkout", "checkout without (an )?account",
  "continue without (an )?account", "(continue|proceed) to guest checkout", "^guest$",
  "als gast( bestellen| fortfahren| weiter)?", "weiter als gast", "gastbestellung", "ohne (kunden)?konto (bestellen|fortfahren|weiter)",
  "(commander|continuer|poursuivre) (en tant qu'|comme |en )(mode )?invit[ée]", "(passer )?(la )?commande en (mode )?invit[ée]",
  "(commander|continuer) sans (creer de |créer de )?compte",
  "(continuar|comprar) como invitad[oa]", "(continuar|comprar) sin (crear una )?cuenta", "continua come ospite", "acquista come ospite",
  "(continua|acquista|procedi) senza registrazione",
  "(doorgaan|bestellen|verder) als gast", "kontynuuj jako gość", "(kup|zamów) bez rejestracji", "fortsätt som gäst", "fortsæt som gæst",
  "fortsett som gjest", "jatka vieraana", "pokračovat (jako host|bez registrace)", "misafir olarak devam",
]);

/** Final-step buttons SignalGuard never clicks: they place a real order or take payment. */
export const PLACE_ORDER_SOURCE = alt([
  "place( my)? order", "pay now", "complete (order|purchase|payment)", "submit order", "confirm (order|purchase|payment)", "buy now and pay",
  "zahlungspflichtig bestellen", "kaufen und bezahlen", "jetzt bezahlen", "payer", "confirmer (la|ma) commande", "realizar pedido",
  "confirmar (pedido|compra)", "pagar ahora", "conferma (ordine|acquisto)", "paga ora", "betalen", "nu betalen", "zamawiam i płacę",
  "kupuję i płacę", "slutför (köp|beställning)", "betal nu", "maksa", "objednat s povinností platby",
]);

export const ADD_TO_CART = new RegExp(ADD_TO_CART_SOURCE, "iu");
export const BUY_NOW = new RegExp(BUY_NOW_SOURCE, "iu");
export const NOT_ADD = new RegExp(NOT_ADD_SOURCE, "iu");
export const CHECKOUT_TEXT = new RegExp(CHECKOUT_SOURCE, "iu");
export const EXPRESS_PAY = new RegExp(EXPRESS_PAY_SOURCE, "iu");
export const CART_WORD = new RegExp(`(^|[^\\p{L}])(${CART_WORD_SOURCE})([^\\p{L}]|$)`, "iu");
export const CART_PATH = new RegExp(CART_PATH_SOURCE, "i");
export const ACCEPT_COOKIES = new RegExp(ACCEPT_COOKIES_SOURCE, "iu");
export const GUEST_CHECKOUT = new RegExp(GUEST_CHECKOUT_SOURCE, "iu");
export const PLACE_ORDER = new RegExp(PLACE_ORDER_SOURCE, "iu");

/** A button label tidied for matching: whitespace collapsed, price and count suffixes dropped. */
export function normalizeLabel(text: string): string {
  return foldAccents(text)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+/u, "");
}

export function isAddToCartLabel(text: string): boolean {
  const t = normalizeLabel(text);
  return t.length > 0 && t.length <= 60 && ADD_TO_CART.test(t) && !NOT_ADD.test(t);
}

export function isCheckoutLabel(text: string): boolean {
  const t = normalizeLabel(text);
  return t.length > 0 && t.length <= 60 && CHECKOUT_TEXT.test(t) && !EXPRESS_PAY.test(t) && !PLACE_ORDER.test(t);
}

/** A sold-out product's button or notice. */
export const SOLD_OUT_SOURCE = alt([
  "sold ?out", "out of stock", "unavailable", "notify me", "email me when", "ausverkauft", "nicht (mehr )?verfügbar", "nicht lieferbar",
  "épuisé", "en rupture", "rupture de stock", "agotado", "sin stock", "no disponible", "esaurito", "non disponibile", "uitverkocht",
  "niet (meer )?(beschikbaar|leverbaar)", "wyprzedan", "niedostępn", "brak w magazynie", "slutsåld", "slut i lager", "udsolgt",
  "utsolgt", "loppuunmyyty", "vyprodáno", "není skladem", "tükendi", "stokta yok", "нет в наличии", "распродано", "نفذ", "نفدت",
  "غير متوفر", "אזל", "在庫切れ", "售罄", "缺货", "품절",
]);

/** An empty cart page or drawer. */
export const EMPTY_CART_SOURCE = alt([
  "(your |the )?(shopping )?(cart|bag|basket) is (currently )?empty", "you have no items in your (shopping )?(cart|bag|basket)",
  "there are no (items|products) in your (shopping )?(cart|bag|basket)", "no (items|products) in (your |the )?(shopping )?(cart|bag|basket)", "nothing in your (cart|bag|basket)",
  "keine artikel (in deinem|in ihrem|im) warenkorb",
  "(ihr |dein )?warenkorb ist (noch )?leer", "votre panier est vide", "(tu|el) carrito está vacío", "(tu|la) cesta está vacía",
  "il (tuo )?carrello è vuoto", "(je|uw) winkel(wagen|mand) is leeg", "(twój )?koszyk jest pusty", "(din )?varukorg(en)? är tom",
  "(din )?(indkøbs)?kurv(en)? er tom", "handlekurven (din )?er tom", "ostoskori(si)? on tyhjä", "(váš )?košík je prázdný",
  "sepetiniz boş", "корзина пуста", "سلة التسوق فارغة", "السلة فارغة", "カートに商品がありません", "购物车(是空的|为空)",
]);

/** A message that the product went into the cart. */
export const ADDED_TO_CART_SOURCE = alt([
  "added to (your )?(shopping )?(cart|bag|basket)", "(item|product) added", "(in den|zum) warenkorb (gelegt|hinzugefügt)",
  "wurde (dem|zum) warenkorb hinzugefügt", "ajouté au panier", "añadido al carrito", "agregado al carrito", "añadido a la cesta",
  "aggiunto al carrello", "toegevoegd aan (je |uw )?winkel(wagen|mand)", "dodano do koszyka", "(lagd|tillagd) i varukorgen",
  "lagt i kurven", "lagt i handlekurven", "lisätty ostoskoriin", "přidáno do košíku", "sepete eklendi", "добавлен(о)? в корзину",
  "تمت الإضافة إلى السلة", "カートに追加しました", "已加入购物车",
]);

/** Terms checkboxes some carts require before checkout. Never a newsletter or marketing box. */
export const TERMS_SOURCE = foldAccents(
  "agree|terms|conditions|t&c|agb|geschäftsbedingungen|cgv|conditions générales|condiciones|términos|termini|condizioni|voorwaarden|regulamin|warunki|villkor|vilkår|ehdot|podmínk|şart|koşul|условия|الشروط|規約|条款"
);
export const NOT_TERMS_SOURCE = alt(["newsletter", "marketing", "subscribe", "abonn", "sms", "e-?mail", "offers", "angebote", "promotions", "werbung"]);

/** A product button that asks for a size or other option before it becomes Add to cart. */
export const CHOOSE_OPTION_SOURCE = `^(${alt([
  "(please )?(select|choose|pick) (a |an |your |the )?(size|colou?r|option|variant|style|fit|length|width|amount|quantity|flavou?r|scent|shade)",
  "(bitte )?(größe|grösse|farbe|variante) (aus)?wählen", "wähle (eine |deine |die )?(größe|grösse|farbe|variante)",
  "(choisi(r|ssez)|sélectionne(r|z)?) (une |la |votre |ta )?(taille|couleur|pointure|option)",
  "(selecciona|seleccione|elige|elija|escoge) (una |la |tu |su )?(talla|color|opción|medida)",
  "(seleziona|scegli) (una |la |il )?(taglia|colore|misura|opzione)",
  "(kies|selecteer) (een |je |uw )?(maat|kleur|optie)", "wybierz (rozmiar|kolor|wariant)", "välj (en |din )?(storlek|färg|variant|smak)", "vælg (en |din )?(størrelse|farve|variant|smag)", "velg (en |din )?(størrelse|farge|variant|smak)", "valitse (koko|väri|vaihtoehto|maku)",
  "vyberte (velikost|barvu)", "(selecione|escolha) (o |um |a )?(tamanho|cor)",
  "(beden|renk) seç", "выберите (размер|цвет)", "اختر (المقاس|اللون)", "サイズを選択", "选择(尺码|尺寸|颜色)", "사이즈 선택",
])})`;
export const CHOOSE_OPTION = new RegExp(CHOOSE_OPTION_SOURCE, "iu");
