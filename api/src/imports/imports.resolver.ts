import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ArgsType, Args, Field, ID, Mutation, Resolver } from '@nestjs/graphql';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { IsUUID, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import type { Advisor } from '../auth/advisor.entity';
import { CurrentAdvisor } from '../auth/current-advisor.decorator';
import { Client } from '../clients/client.entity';
import { lockOwnedClient } from '../clients/clients.service';
import { HoldingsService } from '../holdings/holdings.service';
import { MAX_CSV_CHARS, validateHoldingsCsv, type HoldingsCsvResult } from './holdings-import';
import { ImportPreview, ImportResult } from './imports.models';

const MAX_LISTED_ERRORS = 10;

/** Validated by the global ValidationPipe; the length check runs before any parsing. */
@ArgsType()
class ImportArgs {
  @Field(() => ID)
  @IsUUID()
  clientId: string;

  @Field(() => String)
  @MaxLength(MAX_CSV_CHARS, {
    message: `csv must be at most ${MAX_CSV_CHARS} characters`,
  })
  csv: string;
}

@Resolver()
export class ImportsResolver {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly holdings: HoldingsService,
  ) {}

  /** Validates only; writes nothing. A client the caller does not own is NOT_FOUND. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Mutation(() => ImportPreview, {
    description: 'Check a holdings CSV without saving anything',
  })
  async previewHoldingsImport(
    @CurrentAdvisor() advisor: Advisor,
    @Args() { clientId, csv }: ImportArgs,
  ): Promise<ImportPreview> {
    const owned = await this.dataSource.getRepository(Client).existsBy({ id: clientId, advisorId: advisor.id });
    if (!owned) throw new NotFoundException(`Client ${clientId} not found`);
    return validateHoldingsCsv(csv);
  }

  /** Re-validates server-side, then writes every row in one transaction, or nothing. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Mutation(() => ImportResult, {
    description: 'Import a holdings CSV. Nothing is saved if any row has an error',
  })
  async importHoldings(
    @CurrentAdvisor() advisor: Advisor,
    @Args() { clientId, csv }: ImportArgs,
  ): Promise<ImportResult> {
    return this.dataSource.transaction(async (manager) => {
      await lockOwnedClient(manager, advisor.id, clientId);
      const result = validateHoldingsCsv(csv);
      assertImportable(result);
      const imported = await this.holdings.addMany(
        manager,
        clientId,
        result.rows.map((r) => ({
          ticker: r.ticker,
          shares: r.shares as number,
          costBasisPerShare: r.costBasisPerShare as number,
        })),
      );
      return { imported };
    });
  }
}

function assertImportable(result: HoldingsCsvResult): void {
  if (result.fileError) throw new BadRequestException(result.fileError);
  if (result.errorCount === 0) return;
  const listed = result.rows
    .filter((r) => r.error)
    .slice(0, MAX_LISTED_ERRORS)
    .map((r) => `Row ${r.line}: ${r.error}`);
  const more = result.errorCount - listed.length;
  throw new BadRequestException(`Nothing was imported. ${listed.join(' ')}${more > 0 ? ` And ${more} more.` : ''}`);
}
