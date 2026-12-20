import { MigrationInterface, QueryRunner } from "typeorm";

export class SessionAdvisorIndex1797610158140 implements MigrationInterface {
    name = 'SessionAdvisorIndex1797610158140'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE INDEX "IDX_7ecd3dfa5a5a7766eda5c89b66" ON "session" ("advisorId") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_7ecd3dfa5a5a7766eda5c89b66"`);
    }

}
