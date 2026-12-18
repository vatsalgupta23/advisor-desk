import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { Client, ClientType } from './client.entity';
import { CreateClientInput } from './dto/create-client.input';

/**
 * Loads a client the advisor owns and locks its row (SELECT ... FOR UPDATE) for the rest of the
 * transaction. Another advisor's client is reported as not found. Locking the parent row
 * serializes concurrent writers of the same client's holdings / founder profile.
 */
export async function lockOwnedClient(manager: EntityManager, advisorId: string, id: string): Promise<Client> {
  const client = await manager
    .getRepository(Client)
    .createQueryBuilder('c')
    .setLock('pessimistic_write')
    .where('c.id = :id AND c."advisorId" = :advisorId', { id, advisorId })
    .getOne();
  if (!client) throw new NotFoundException(`Client ${id} not found`);
  return client;
}

@Injectable()
export class ClientsService {
  constructor(@InjectRepository(Client) private readonly repo: Repository<Client>) {}

  findAll(advisorId: string): Promise<Client[]> {
    return this.repo.find({ where: { advisorId }, order: { name: 'ASC' } });
  }

  async findOne(advisorId: string, id: string): Promise<Client> {
    const client = await this.repo.findOne({ where: { id, advisorId } });
    if (!client) throw new NotFoundException(`Client ${id} not found`);
    return client;
  }

  async create(advisorId: string, input: CreateClientInput): Promise<Client> {
    try {
      return await this.repo.save(this.repo.create({ ...input, advisorId }));
    } catch (err) {
      // 23505 = Postgres unique violation (email already used by this advisor)
      if (err instanceof QueryFailedError && (err as any).code === '23505') {
        throw new ConflictException(`A client with email ${input.email} already exists`);
      }
      throw err;
    }
  }

  async setType(advisorId: string, id: string, type: ClientType): Promise<void> {
    const result = await this.repo.update({ id, advisorId }, { type });
    if (!result.affected) throw new NotFoundException(`Client ${id} not found`);
  }
}
