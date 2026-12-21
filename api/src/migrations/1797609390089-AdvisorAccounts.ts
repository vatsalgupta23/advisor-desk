import { MigrationInterface, QueryRunner } from "typeorm";

export class AdvisorAccounts1797609390089 implements MigrationInterface {
    name = 'AdvisorAccounts1797609390089'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "advisor" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "name" character varying NOT NULL, "passwordHash" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_0cdae2f0f94c29535b8e322c921" UNIQUE ("email"), CONSTRAINT "PK_41bd0367a08f2d8c34560a2785e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "session" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tokenHash" character varying NOT NULL, "advisorId" uuid NOT NULL, "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_ff3b5bfd0767bd32942e5ccaad0" UNIQUE ("tokenHash"), CONSTRAINT "PK_f55da76ac1c3ac420f444d2ff11" PRIMARY KEY ("id"))`);
        // Placeholder owner for pre-existing clients. NULL passwordHash means nobody can sign in as it.
        await queryRunner.query(`INSERT INTO "advisor" ("email", "name", "passwordHash") VALUES ('legacy@advisor-desk.local', 'Legacy data', NULL)`);
        await queryRunner.query(`ALTER TABLE "client" ADD "advisorId" uuid`);
        await queryRunner.query(`UPDATE "client" SET "advisorId" = (SELECT "id" FROM "advisor" WHERE "email" = 'legacy@advisor-desk.local')`);
        await queryRunner.query(`ALTER TABLE "client" ALTER COLUMN "advisorId" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "client" DROP CONSTRAINT "UQ_6436cc6b79593760b9ef921ef12"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_71d2a5e73e04aaf84f636a3134" ON "client" ("advisorId", "email") `);
        await queryRunner.query(`ALTER TABLE "client" ADD CONSTRAINT "FK_92147251475e47673784e3bd875" FOREIGN KEY ("advisorId") REFERENCES "advisor"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "session" ADD CONSTRAINT "FK_7ecd3dfa5a5a7766eda5c89b667" FOREIGN KEY ("advisorId") REFERENCES "advisor"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "session" DROP CONSTRAINT "FK_7ecd3dfa5a5a7766eda5c89b667"`);
        await queryRunner.query(`ALTER TABLE "client" DROP CONSTRAINT "FK_92147251475e47673784e3bd875"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_71d2a5e73e04aaf84f636a3134"`);
        await queryRunner.query(`ALTER TABLE "client" ADD CONSTRAINT "UQ_6436cc6b79593760b9ef921ef12" UNIQUE ("email")`);
        // Re-adding the email unique fails if two advisors now share a client email; that is intended (data would be ambiguous).
        await queryRunner.query(`ALTER TABLE "client" DROP COLUMN "advisorId"`);
        await queryRunner.query(`DROP TABLE "session"`);
        await queryRunner.query(`DROP TABLE "advisor"`);
    }

}
