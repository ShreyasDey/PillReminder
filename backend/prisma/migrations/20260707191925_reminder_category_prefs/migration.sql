-- AlterTable
ALTER TABLE "PatientProfile" ADD COLUMN     "remindAppointments" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "remindDoses" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "remindRefills" BOOLEAN NOT NULL DEFAULT true;
