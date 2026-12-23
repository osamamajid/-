-- 1) جلسات المستخدم: يزيد الرقم عند التعطيل فتبطل كل الرموز الصادرة قبله
ALTER TABLE "users" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- 2) نسخة ثابتة من البنود والحقول داخل كل عقد
ALTER TABLE "contracts" ADD COLUMN "termsSnapshot" TEXT;
ALTER TABLE "contracts" ADD COLUMN "fieldsSnapshot" TEXT;

-- تثبيت العقود الموجودة على نموذجها الحالي (الأولوية للنموذج الذي سُجلت عليه قيم العقد)
UPDATE "contracts" c
SET "termsSnapshot" = COALESCE(t."termsAndConditions", ''),
    "fieldsSnapshot" = (
      SELECT COALESCE(json_agg(json_build_object(
        'id', f."id",
        'fieldKey', f."fieldKey",
        'label', f."label",
        'fieldType', f."fieldType",
        'isRequired', f."isRequired",
        'options', f."options",
        'section', f."section",
        'orderIndex', f."orderIndex",
        'placeholder', f."placeholder",
        'value', v."value"
      ) ORDER BY f."orderIndex"), '[]'::json)::text
      FROM "contract_fields" f
      LEFT JOIN "contract_values" v ON v."fieldId" = f."id" AND v."contractId" = c."id"
      WHERE f."templateId" = t."id"
    )
FROM "contract_templates" t
WHERE t."id" = (
  SELECT t2."id"
  FROM "contract_templates" t2
  WHERE t2."contractTypeId" = c."contractTypeId" AND t2."isDefault" = true
  ORDER BY (
    SELECT COUNT(*) FROM "contract_values" v2
    JOIN "contract_fields" f2 ON f2."id" = v2."fieldId"
    WHERE v2."contractId" = c."id" AND f2."templateId" = t2."id"
  ) DESC, t2."createdAt" ASC, t2."id" ASC
  LIMIT 1
);

-- 3) حذف القيم المكتوبة في النماذج من سجل التدقيق (قد تتضمن كلمات مرور)
UPDATE "audit_logs"
SET "details" = ("details"::jsonb - 'valuePreview')::text
WHERE "entity" = 'UserActivity' AND "details" LIKE '%"valuePreview"%';

-- 4) توحيد الاسم في الإعدادات التي ما زالت على القيمة الافتراضية القديمة فقط
UPDATE "settings" SET "value" = 'شركة مِيثَاق للخدمات العامة وإصدار العقود'
WHERE "key" = 'company_name' AND "value" = 'شركة عَقيد للخدمات العامة وإصدار العقود';
UPDATE "settings" SET "value" = 'وثيقة رسمية صادرة عبر منصة مِيثَاق الإلكترونية - يحق لأطراف العقد التحقق من صحته إلكترونياً'
WHERE "key" = 'contract_footer_text' AND "value" = 'وثيقة رسمية صادرة عبر منصة عَقيد الإلكترونية - يحق لأطراف العقد التحقق من صحته إلكترونياً';
