/**
 * Common passwords of 8 characters or more, plus common stems (a stem with digits after it is
 * refused too). English lists' most used entries, and Afrikaans and South African ones.
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(
  `password passw0rd p@ssword p@ssw0rd qwerty qwertyui qwertyuiop qwerty123 qwerty1234 1q2w3e4r 1q2w3e4r5t 1qaz2wsx zaq12wsx
  q1w2e3r4 q1w2e3r4t5 asdfghjk asdfghjkl asdfasdf zxcvbnm zxcvbnm1 qazwsx qazwsxedc 12345678 123456789 1234567890 0123456789
  87654321 987654321 0987654321 11223344 12341234 12344321 123123123 123321123 147258369 741852963 789456123 159753456
  abcd1234 abc12345 a1b2c3d4 abcdefgh abcdefg abcdef letmein welcome welkom iloveyou ilovejesus sunshine princess football
  baseball superman batman dragon monkey shadow master michael jennifer jessica ashley charlie jordan23 trustno1 starwars
  whatever computer internet samsung google facebook liverpool arsenal chelsea manchester barcelona pokemon naruto
  administrator admin1234 changeme secret letmein1 login1234 access14 mustang corvette ferrari mercedes blink182
  wagwoord geheim liefie liefling skattie skatjie jesus jesusleef godisgoed godisliefde mamma pappa ouma oupa springbok
  springbokke bokke bluebulls stormers sharks kaizerchiefs orlandopirates suidafrika southafrica capetown kaapstad pretoria
  johannesburg durban slaag slaagslaag skool matriek`
    .split(/\s+/)
    .filter(Boolean),
);
