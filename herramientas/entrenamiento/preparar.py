"""LVIS -> clases propias (128 de siempre + las de nuevas.txt). Guarda, por foto, cajas y qué clases están comprobadas (LVIS no etiqueta todo en cada foto)."""
import json, zipfile, collections, pathlib, pickle, numpy as np
V = [l.split('|')[0] for l in pathlib.Path('../INVENTARIO-FOTO/herramientas/clases.txt').read_text('utf8').splitlines() if l and l[0] != '#'][:128]
M = '''chair:chair,folding_chair,deck_chair|armchair:armchair,recliner|stool:stool,footstool|bench:bench|sofa:sofa,loveseat,futon,sofa_bed|table:table,coffee_table,dining_table,kitchen_table|desk:desk
bed:bed,bunk_bed|bookshelf:bookcase|cabinet:cabinet,cupboard,wardrobe|filing cabinet:file_cabinet|drawer:drawer|coat rack:coatrack,hatrack|mirror:mirror|picture frame:painting|curtain:curtain,shower_curtain|rug:rug,carpet,bath_mat
pillow:pillow,cushion|whiteboard:blackboard|trash can:trash_can,wastebasket|lamp:lamp,table_lamp|clock:clock,alarm_clock,wall_clock|vase:vase|candle:candle|flag:flag|computer monitor:monitor_(computer_equipment) computer_monitor
television:television_set|laptop:laptop_computer|computer keyboard:computer_keyboard|computer mouse:mouse_(computer_equipment)|printer:printer|projector:projector|telephone:telephone|cell phone:cellular_telephone|camera:camera,camcorder
speaker:speaker_(stero_equipment)|headphones:headset,earphone|microphone:microphone|remote control:remote_control|calculator:calculator|stapler:stapler_(stapling_machine)|scissors:scissors|pen:pen|notebook:notebook|ring binder:binder
book:book,hardback_book,paperback_book|magazine:magazine|vinyl record:phonograph_record|turntable:record_player|guitar:guitar|piano:piano|drum:drum_(musical_instrument)|ball:ball,tennis_ball,baseball,basketball,soccer_ball,softball,beachball,volleyball
doll:doll|teddy bear:teddy_bear|bottle:bottle,beer_bottle,wine_bottle,water_bottle|wine glass:wineglass|drinking glass:glass_(drink_container)|cup:cup,mug,teacup|bowl:bowl,soup_bowl|plate:plate|fork:fork|knife:knife,steak_knife|spoon:spoon,wooden_spoon,soupspoon
frying pan:pan_(for_cooking),frying_pan|cooking pot:pot,Crock_Pot|kettle:kettle,teakettle|coffee maker:coffee_maker|toaster:toaster|blender:blender|microwave oven:microwave_oven|oven:oven,toaster_oven|refrigerator:refrigerator
washing machine:automatic_washer|sink:sink,kitchen_sink|toilet:toilet|towel:towel,bath_towel,hand_towel,dishtowel|fan:fan|air conditioner:air_conditioner|heater radiator:radiator|vacuum cleaner:vacuum_cleaner|iron:iron_(for_clothing)|bucket:bucket
can:can,beer_can|jar:jar|cardboard box:box,carton|crate:crate|basket:basket,shopping_basket,clothes_hamper|barrel:barrel|ladder:ladder,stepladder|fire extinguisher:fire_extinguisher|toolbox:toolbox|hammer:hammer|screwdriver:screwdriver|wrench:wrench|drill:drill
bicycle:bicycle|car:car_(automobile),minivan,cab_(taxi)|motorcycle:motorcycle|backpack:backpack|handbag:handbag,tote_bag,clutch_bag|suitcase:suitcase|umbrella:umbrella,parasol|shoe:shoe,boot,sandal_(type_of_shoe)
hat:hat,baseball_cap,beanie,cowboy_hat,bonnet|jacket:jacket,coat,blazer,parka|shirt:shirt,polo_shirt|glasses:spectacles,sunglasses|watch:watch'''
MAPA = {}; PRIMERA = {}
for x in M.replace('\n', '|').split('|'):
    a, b = x.split(':'); i = V.index(a); PRIMERA[i] = b.split(',')[0]
    for n in b.split(','): MAPA[n] = i
VIEJAS = len(V)
NUEVAS = [l.split('|') for l in pathlib.Path('nuevas.txt').read_text('utf8').splitlines() if l and l[0] != '#']
OI = {}; OI1 = {}   # Open Images -> clase; la primera de cada grupo sirve para los "no hay"
for x in pathlib.Path('oi_viejas.txt').read_text('utf8').strip().split('|'):
    a, b = x.split(':'); i = V.index(a); OI1[b.split(',')[0]] = i
    for n in b.split(','): OI[n] = i
for en, _, _, _, lv, oi in NUEVAS:
    i = len(V); V.append(en)
    if lv:
        PRIMERA[i] = lv.split(',')[0]
        for n in lv.split(','): MAPA[n] = i
    if oi:
        OI1[oi.split(',')[0]] = i
        for n in oi.split(','): OI[n] = i
def leer(p):
    z = zipfile.ZipFile(p); d = json.load(z.open([n for n in z.namelist() if n.endswith('.json')][0])); N = {c['id']: c['name'] for c in d['categories']}
    falta = [n for n in MAPA if n not in N.values()]; print('no existen en LVIS:', falta)
    prim = {n: i for i, n in PRIMERA.items()}; F = {}
    for i in d['images']:
        neg = {prim[N[c]] for c in i['neg_category_ids'] if N[c] in prim}; dudosa = {MAPA[N[c]] for c in i['not_exhaustive_category_ids'] if N[c] in MAPA}
        F[i['id']] = dict(ruta='/'.join(i['coco_url'].split('/')[-2:]), w=i['width'], h=i['height'], neg=neg, dudosa=dudosa, cajas=[], visto=set())
    for a in d['annotations']:
        n = N[a['category_id']]
        if n not in MAPA: continue
        x, y, w, h = a['bbox']; f = F[a['image_id']]; f['cajas'].append((MAPA[n], x, y, x + w, y + h)); f['visto'].add(n)
    for f in F.values():
        c = {b[0] for b in f['cajas']}; f['neg'] -= c; f['comp'] = c - f['dudosa']
    return F
if __name__ == '__main__':
    R = {}
    for k in ('train', 'val'):
        F = leer(f'descargas/lvis_v1_{k}.json.zip'); R[k] = F
        n = collections.Counter(b[0] for f in F.values() for b in f['cajas']); im = collections.Counter(c for f in F.values() for c in {b[0] for b in f['cajas']})
        print(k, 'fotos', len(F), 'con objetos', sum(bool(f['cajas']) for f in F.values()), 'cajas', sum(n.values()), 'clases', len(n))
        print('  pocas fotos:', [(V[c], im[c]) for c in sorted(im, key=im.get) if im[c] < (60 if k == 'train' else 10)])
    print('sin datos:', [v for i, v in enumerate(V) if i not in PRIMERA])
    pickle.dump(R, open('datos2.pkl', 'wb'))
