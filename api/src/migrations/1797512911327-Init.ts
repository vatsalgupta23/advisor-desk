import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1797512911327 implements MigrationInterface {
    name = 'Init1797512911327'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "holding" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "ticker" character varying(10) NOT NULL, "shares" numeric(18,4) NOT NULL, "costBasisPerShare" numeric(18,4) NOT NULL, "clientId" uuid NOT NULL, CONSTRAINT "PK_82c37e949073d49d4b73e34a903" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_e88945c583c22ef8ee8b5f68df" ON "holding" ("clientId", "ticker") `);
        await queryRunner.query(`CREATE TABLE "founder_profile" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyName" character varying NOT NULL, "totalShares" integer NOT NULL, "fairValuePerShare" numeric(18,4) NOT NULL, "vestingStartDate" date NOT NULL, "cliffMonths" integer NOT NULL DEFAULT '12', "vestingMonths" integer NOT NULL DEFAULT '48', "filed83b" boolean NOT NULL DEFAULT false, "companyCash" numeric(18,2) NOT NULL, "monthlyBurn" numeric(18,2) NOT NULL, "clientId" uuid NOT NULL, CONSTRAINT "REL_624a5a0c37b73933896b5b0218" UNIQUE ("clientId"), CONSTRAINT "PK_215e768c8c864bf20b431258410" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."client_type_enum" AS ENUM('INDIVIDUAL', 'FOUNDER')`);
        await queryRunner.query(`CREATE TABLE "client" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "email" character varying NOT NULL, "type" "public"."client_type_enum" NOT NULL DEFAULT 'INDIVIDUAL', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_6436cc6b79593760b9ef921ef12" UNIQUE ("email"), CONSTRAINT "PK_96da49381769303a6515a8785c7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "holding" ADD CONSTRAINT "FK_cf214a1bc1e997335663efb08b2" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "founder_profile" ADD CONSTRAINT "FK_624a5a0c37b73933896b5b02182" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "founder_profile" DROP CONSTRAINT "FK_624a5a0c37b73933896b5b02182"`);
        await queryRunner.query(`ALTER TABLE "holding" DROP CONSTRAINT "FK_cf214a1bc1e997335663efb08b2"`);
        await queryRunner.query(`DROP TABLE "client"`);
        await queryRunner.query(`DROP TYPE "public"."client_type_enum"`);
        await queryRunner.query(`DROP TABLE "founder_profile"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e88945c583c22ef8ee8b5f68df"`);
        await queryRunner.query(`DROP TABLE "holding"`);
    }

}
