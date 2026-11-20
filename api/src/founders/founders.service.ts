import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FounderProfile } from './founder-profile.entity';
import { UpsertFounderProfileInput } from './founder.models';

@Injectable()
export class FoundersService {
  constructor(@InjectRepository(FounderProfile) private readonly repo: Repository<FounderProfile>) {}

  findByClient(clientId: string): Promise<FounderProfile | null> {
    return this.repo.findOne({ where: { clientId } });
  }

  async upsert(input: UpsertFounderProfileInput): Promise<FounderProfile> {
    const existing = await this.findByClient(input.clientId);
    return this.repo.save(existing ? this.repo.merge(existing, input) : this.repo.create(input));
  }
}
