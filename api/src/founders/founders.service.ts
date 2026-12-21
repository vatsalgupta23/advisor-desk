import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { FounderProfile } from './founder-profile.entity';
import { UpsertFounderProfileInput } from './founder.models';
import { Client, ClientType } from '../clients/client.entity';
import { lockOwnedClient } from '../clients/clients.service';

@Injectable()
export class FoundersService {
  constructor(
    @InjectRepository(FounderProfile) private readonly repo: Repository<FounderProfile>,
    private readonly dataSource: DataSource,
  ) {}

  /** Used by the Client.founderProfile field, which only runs under an advisor-scoped client. */
  findByClient(clientId: string): Promise<FounderProfile | null> {
    return this.repo.findOne({ where: { clientId } });
  }

  /**
   * Creates or updates the profile and marks the client a founder, all in one transaction.
   * The client row is locked first (and must belong to the advisor), so concurrent upserts for the
   * same client are serialized and cannot double-insert.
   */
  async upsert(advisorId: string, input: UpsertFounderProfileInput): Promise<FounderProfile> {
    return this.dataSource.transaction(async (manager) => {
      const client = await lockOwnedClient(manager, advisorId, input.clientId);
      if (client.type !== ClientType.FOUNDER) {
        await manager.getRepository(Client).update({ id: client.id }, { type: ClientType.FOUNDER });
      }
      const repo = manager.getRepository(FounderProfile);
      const existing = await repo.findOne({ where: { clientId: input.clientId } });
      return repo.save(existing ? repo.merge(existing, input) : repo.create(input));
    });
  }
}
