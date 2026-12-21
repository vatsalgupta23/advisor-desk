import { MigrationInterface, QueryRunner } from "typeorm";

export class SignInAttempts1797786305704 implements MigrationInterface {
    name = 'SignInAttempts1797786305704'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "sign_in_attempt" ("emailKey" character varying(64) NOT NULL, "attempts" integer NOT NULL, "windowStart" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_f05f266ca4b45497f570fed6c94" PRIMARY KEY ("emailKey"))`);
        await queryRunner.query(`CREATE INDEX "IDX_bbfacad21b53c596f2cdfb345d" ON "sign_in_attempt" ("windowStart") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_bbfacad21b53c596f2cdfb345d"`);
        await queryRunner.query(`DROP TABLE "sign_in_attempt"`);
    }

}
