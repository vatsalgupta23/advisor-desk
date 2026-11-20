import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Client, ClientType } from './client.entity';
import { CreateClientInput } from './dto/create-client.input';

@Injectable()
export class ClientsService {
  constructor(@InjectRepository(Client) private readonly repo: Repository<Client>) {}

  findAll(): Promise<Client[]> {
    return this.repo.find({ order: { name: 'ASC' } });
  }

  async findOne(id: string): Promise<Client> {
    const client = await this.repo.findOne({ where: { id } });
    if (!client) throw new NotFoundException(`Client ${id} not found`);
    return client;
  }

  async create(input: CreateClientInput): Promise<Client> {
    try {
      return await this.repo.save(this.repo.create(input));
    } catch (err) {
      // 23505 = Postgres unique violation (email already used)
      if (err instanceof QueryFailedError && (err as any).code === '23505') {
        throw new ConflictException(`A client with email ${input.email} already exists`);
      }
      throw err;
    }
  }

  async setType(id: string, type: ClientType): Promise<void> {
    await this.repo.update(id, { type });
  }
}
