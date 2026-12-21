import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientNote } from './client-note.entity';
import { ClientNotesResolver } from './client-notes.resolver';
import { ClientTask } from './client-task.entity';
import { NotesResolver } from './notes.resolver';
import { NotesService } from './notes.service';

@Module({
  imports: [TypeOrmModule.forFeature([ClientNote, ClientTask])],
  providers: [NotesService, NotesResolver, ClientNotesResolver],
  exports: [NotesService],
})
export class NotesModule {}
