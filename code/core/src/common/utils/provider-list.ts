/**
 * A provider of lists from a function that extracts one input. Each input gets its own result, so
 * one that throws does not fail the others. For a provider whose inputs share no work.
 */
export const forEachInput =
  <TInput, TOutput>(extractOne: (input: TInput) => TOutput | Promise<TOutput>) =>
  (inputs: readonly TInput[]): Promise<PromiseSettledResult<TOutput>[]> =>
    Promise.allSettled(inputs.map(async (input) => extractOne(input)));

/**
 * A function that asks a provider of lists for one input: it gives the payload of the input, or
 * throws its failure.
 */
export const forOneInput =
  <TInput, TOutput>(
    provider: (inputs: readonly TInput[]) => Promise<PromiseSettledResult<TOutput>[]>
  ) =>
  async (input: TInput): Promise<TOutput> => {
    const [result] = await provider([input]);
    if (result.status === 'rejected') {
      throw result.reason;
    }
    return result.value;
  };

/**
 * The results of one call of `provider` for `inputs`: one per input, in the same order. No inputs
 * are no call. When the call itself fails, or does not give one result per input, each input
 * fails with that.
 */
export async function settleList<TInput, TOutput>(
  inputs: readonly TInput[],
  provider: (inputs: readonly TInput[]) => Promise<PromiseSettledResult<TOutput>[]>
): Promise<PromiseSettledResult<TOutput>[]> {
  if (inputs.length === 0) {
    return [];
  }
  try {
    const results = await provider(inputs);
    if (results.length !== inputs.length) {
      throw new Error(
        `A provider gave ${results.length} results for ${inputs.length} inputs. It gives one result per input, in the order of the inputs.`
      );
    }
    return results;
  } catch (reason) {
    return inputs.map(() => ({ status: 'rejected', reason }));
  }
}

/**
 * What a middleware gives for one input of a call: its own payload over the one from downstream.
 * Its own failure is the result. With nothing of its own, the result is the one from downstream.
 */
export function overDownstream<TPayload extends object>(
  ours: PromiseSettledResult<TPayload | undefined> | undefined,
  downstream: PromiseSettledResult<TPayload | undefined>,
  merge: (ours: TPayload, downstream: TPayload | undefined) => TPayload = (payload, below) => ({
    ...below,
    ...payload,
  })
): PromiseSettledResult<TPayload | undefined> {
  if (ours?.status === 'rejected') {
    return ours;
  }
  if (!ours?.value || downstream.status === 'rejected') {
    return downstream;
  }
  return {
    status: 'fulfilled',
    value: downstream.value === undefined ? ours.value : merge(ours.value, downstream.value),
  };
}
