-- Tipos de asiento como en CHAVIX (DIARIO, APERTURA, AJUSTE, CIERRE).
UPDATE "libro_diario" SET "tipo_asiento" = 'DIARIO' WHERE "tipo_asiento" IN ('MANUAL', 'AUTOMATICO');
