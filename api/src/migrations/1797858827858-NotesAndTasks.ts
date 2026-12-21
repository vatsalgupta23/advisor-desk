import { MigrationInterface, QueryRunner } from "typeorm";

export class NotesAndTasks1797858827858 implements MigrationInterface {
    name = 'NotesAndTasks1797858827858'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "client_note" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clientId" uuid NOT NULL, "body" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_40ee41847fdbbbb4e02f139c7b1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_69ec62dc48a6f429b25c42929c" ON "client_note" ("clientId", "createdAt") `);
        await queryRunner.query(`CREATE TABLE "client_task" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clientId" uuid NOT NULL, "title" character varying(200) NOT NULL, "dueDate" date NOT NULL, "doneAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_4dfdb120c2c2cf3a70d058d5f62" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_0cd29dbc110815c8bdf7c17761" ON "client_task" ("clientId", "doneAt", "dueDate") `);
        await queryRunner.query(`ALTER TABLE "client_note" ADD CONSTRAINT "FK_0ee92a056f33fd8d0cb2a62a1f6" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "client_task" ADD CONSTRAINT "FK_17ac5aaa98d794dce316826b1b6" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "client_task" DROP CONSTRAINT "FK_17ac5aaa98d794dce316826b1b6"`);
        await queryRunner.query(`ALTER TABLE "client_note" DROP CONSTRAINT "FK_0ee92a056f33fd8d0cb2a62a1f6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_0cd29dbc110815c8bdf7c17761"`);
        await queryRunner.query(`DROP TABLE "client_task"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_69ec62dc48a6f429b25c42929c"`);
        await queryRunner.query(`DROP TABLE "client_note"`);
    }

}
