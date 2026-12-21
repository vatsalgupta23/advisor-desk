import { MigrationInterface, QueryRunner } from "typeorm";

export class PortfolioSnapshots1797852243192 implements MigrationInterface {
    name = 'PortfolioSnapshots1797852243192'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "portfolio_snapshot" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clientId" uuid NOT NULL, "date" date NOT NULL, "marketValue" numeric(18,2) NOT NULL, "costBasis" numeric(18,2) NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5416b78df6fa221ff0eb7a65000" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_fb098869bd287ce0a3a43c530f" ON "portfolio_snapshot" ("clientId", "date") `);
        await queryRunner.query(`ALTER TABLE "portfolio_snapshot" ADD CONSTRAINT "FK_86c4969f776302b5a25992607fc" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "portfolio_snapshot" DROP CONSTRAINT "FK_86c4969f776302b5a25992607fc"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_fb098869bd287ce0a3a43c530f"`);
        await queryRunner.query(`DROP TABLE "portfolio_snapshot"`);
    }

}
