# lib — โค้ดคิดราคากลางที่ใช้ร่วมกัน

`pricing-v2.js` คือโค้ดคิดราคาที่ UD-Cost Hub (`index.html`) และ UD-Total-Station (เว็บ BOQ) ใช้ร่วมกัน ไฟล์นี้มีแต่การคำนวณ ไม่แตะหน้าจอ

```html
<script src="https://ppaocharoen.github.io/UDmaterial-price/lib/pricing-v2.js"></script>
<script>
  const db = await UDPrice.load();            // ดึงชีต A และ B ทั้งหมด
  db.material('0101010100300000');            // ราคาที่ใช้ หน่วย จังหวัด เดือนราคา
  db.compPrice('11');                         // ราคาต่อหน่วยวัสดุมวลรวม + รายละเอียดทุกบรรทัด
  db.wage('ARC-2.9.17-a');                    // ค่าแรง ว480 ตามรหัสคอลัมน์ G
</script>
```

ใน Node: `const UDPrice = require('./lib/pricing-v2.js')`

## ฟังก์ชันหลัก

| ฟังก์ชัน | คืนค่า |
|---|---|
| `UDPrice.load({fetch})` | `DB` ที่มีข้อมูลครบทุกชีต |
| `db.material(code)` | แถววัสดุพาณิชย์ (`price` = คอลัมน์ "ราคาที่ใช้") |
| `db.resolveMat(item)` | รหัสพาณิชย์ตัวแรกที่มีราคา `{matItem, codes, missing}` |
| `db.compPrice(id, {qty, prices, subPrices})` | `{price, raw, complete, lines[]}` — `price` ปัด 2 ตำแหน่ง |
| `db.wage(code)` | แถวค่าแรง ว480 |
| `db.checkCodes()` | รหัสพาณิชย์ใน mat_ref ที่ไม่มีราคา `{dead, fallback}` |
| `db.suggest(name)` | วัสดุพาณิชย์ที่ชื่อใกล้เคียงและมีราคา |
| `UDPrice.units.convertPrice(...)` | แปลงหน่วยราคา `{price, ok, how}` แปลงไม่ได้ `ok:false` |

`compPrice` แต่ละบรรทัดบอกที่มาของราคาใน `source`: `user` (กรอกเอง), `fixed` (ราคาตายตัว), `commerce`, `commerce-fallback` (ใช้รหัสสำรอง), `sub-comp` (ราคาจากส่วนผสมย่อย) และคำเตือนใน `warnings`: `missing_qty`, `missing_price`, `no_commerce_price`, `unit_conversion_failed`, `sub_comp_unit_mismatch`

## กติกาเวอร์ชัน

ห้ามแก้ `pricing-v1.js` ในทางที่ทำให้ผลคำนวณเดิมเปลี่ยน ถ้าต้องเปลี่ยน ให้ทำไฟล์ใหม่ `pricing-v2.js` แล้วให้แต่ละเว็บย้ายไปเมื่อพร้อม


## v2 (21 พ.ย. 2569)

`pricing-v2.js` = v1 + ห้ามแปลงราคาระหว่างหน่วยนับต่างชนิด (เส้น→แผ่น, อัน→ชุด, ท่อน→เส้น …) — `convertPrice` คืน `ok:false, countKind:true` · ยังแปลง: มวล ปริมาตร ความยาว พื้นที่ หีบห่อที่ชื่อบอกขนาด "144 แผ่น"→แผ่น โหล→คำนับ (÷ 12) · ปลายทาง `จุด` (ไฟฟ้า) รับคำนับใดก็ได้ 1:1 (`units.POINT`) · `pricing-v1.js` คงไว้ไม่แก้ ทั้งสองเว็บเปลี่ยนไปใช้ v2 แล้ว

`pricing-v2.js` (30 พ.ย. 2569 · Earth): ชื่อสินค้าท่อเหล็กดำ/ท่อเหลี่ยมที่ไม่ระบุน้ำหนัก คิดน้ำหนักต่อท่อนจากสูตร มอก.107 ภาคผนวก จ. (`units.steelStdMass`) — ท่อกลม 0.02466 t(D−t), ท่อเหลี่ยม 0.0157 t(A+B−3.287t) ปัด 3 ตำแหน่งนัยสำคัญ (= ค่าตาราง) · นิ้ว: ท่อกลมใช้ OD JIS, ท่อเหลี่ยมเทียบด้านในตาราง ข.1 ที่ห่าง ≤ 2 มม. ไม่มีใช้ × 25.4 · ไม่คิดท่อเคลือบสังกะสี · น้ำหนักในชื่อเป็นช่วง ("30 -33 กก.") ไม่ใช้ (`units.massRange`) — ราคาที่แปลงได้อยู่แล้วไม่เปลี่ยน

## takeoff-v1.js (25 พ.ย. 2569) — ใบถอดปริมาณ (ใช้เฉพาะ Cost Hub)

ข้อมูลต่อโครงการ `p.boq.takeoff = {groups:[{id, name, note, dest, vars:[{n, e}], lines:[{id, label, e, dia, row}]}]}` · `Takeoff.evalGroup(g)` คิดค่าและบรรทัดของกลุ่ม · `Takeoff.rowTotals(tk)` รวมตามรายการ BOQ · `Takeoff.rowQty(net, waste)` = ปัด 2 ตำแหน่ง(สุทธิ × (1 + % เผื่อ/100)) · สูตรอ่านด้วยตัวแยกคำในไฟล์ (ไม่ใช้ eval) · เหล็กเสริม กก./ม. = d²/162 และ % เผื่อตามขนาด เท่ากับ Total Station `tools/takeoff.py` · ชีต Excel "รายการคำนวณปริมาณงาน" อยู่ใน `formxlsx-v1.js` (`data.takeoff = {rows, defs}` — Total Station ส่งรูปแบบเดียวกันได้)

## steeltab-v1.js (27 พ.ย. 2569) — ตารางท่อเหล็กโครงสร้าง JIS (มอก. 107-2566)

ท่อกลม JIS G 3444 (ตาราง ก.1, 128 ขนาด) · ท่อเหลี่ยมจัตุรัส / ผืนผ้า JIS G 3466 (ตาราง ข.1 51 ขนาด, ค.1 59 ขนาด) — กก./ม. ตามตาราง (ตรวจกับสูตรภาคผนวก จ. แล้ว) · `SteelTab.list[type]`, `SteelTab.find(key)` · ใช้ในใบถอดปริมาณ: เหล็กรูปพรรณ = ยาวรวมต่อหน้าตัด × (1 + เผื่อ 3%) ÷ 6 ม. ปัดขึ้นเป็นท่อนเต็ม (6.387 → 7 ท่อน) × กก./ม. (`Takeoff.steelBreak`, `Takeoff.rowQtyT`)
