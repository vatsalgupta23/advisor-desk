import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Client } from '../clients/client.entity';
import { FounderProfile } from './founder-profile.entity';
import { FoundersService } from './founders.service';

/**
 * Adds the `founderProfile` field to the `Client` type from inside the founders module.
 * NestJS lets several resolvers contribute fields to one GraphQL type, which keeps
 * modules from depending on each other in a circle.
 */
@Resolver(() => Client)
export class ClientFounderResolver {
  constructor(private readonly foundersService: FoundersService) {}

  @ResolveField('founderProfile', () => FounderProfile, { nullable: true })
  getFounderProfile(@Parent() client: Client): Promise<FounderProfile | null> {
    return this.foundersService.findByClient(client.id);
  }
}
