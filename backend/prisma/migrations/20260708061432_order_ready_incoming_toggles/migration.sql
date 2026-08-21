-- AlterTable
ALTER TABLE "PatientProfile" ADD COLUMN     "remindOrderReady" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Pharmacy" ADD COLUMN     "orderRemindersOn" BOOLEAN NOT NULL DEFAULT true;
