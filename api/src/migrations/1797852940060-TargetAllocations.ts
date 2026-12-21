import { MigrationInterface, QueryRunner } from "typeorm";

export class TargetAllocations1797852940060 implements MigrationInterface {
    name = 'TargetAllocations1797852940060'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "target_allocation" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clientId" uuid NOT NULL, "ticker" character varying(10) NOT NULL, "targetPct" numeric(5,2) NOT NULL, CONSTRAINT "PK_3c98c6e09099290dd28a1b032ba" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_2443f33910f0e91b61fc30db63" ON "target_allocation" ("clientId", "ticker") `);
        await queryRunner.query(`ALTER TABLE "target_allocation" ADD CONSTRAINT "FK_09d65203f00e1f16913ac8dc1a6" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "target_allocation" DROP CONSTRAINT "FK_09d65203f00e1f16913ac8dc1a6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_2443f33910f0e91b61fc30db63"`);
        await queryRunner.query(`DROP TABLE "target_allocation"`);
    }

}
